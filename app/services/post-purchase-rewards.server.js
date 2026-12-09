import { randomBytes, randomUUID } from "node:crypto";
import prisma from "../db.server";
import { unauthenticated } from "../shopify.server";
import { getDiscountCodeConflict } from "./discount-code.server";
import {
  buildRewardEmailRecipients,
  isAppEmailConfigured,
  sendRewardEmail,
} from "./reward-email.server";
import { rewardCollections } from "./reward-mongo.server.js";
import {
  normalizeRewardCampaign,
  readRewardCampaign,
  serializeRewardCampaign,
} from "../utils/reward-campaign";

const MAX_ATTEMPTS = 5;
const SHOPIFY_SESSION_RECONNECT_MESSAGE =
  "Reconnect this store to restore background Shopify access, then open the Post-purchase rewards page again.";
const missingShopSession = (error) =>
  /Could not find a session for shop/i.test(
    error instanceof Error ? error.message : String(error),
  );
const orderGid = (payload) =>
  String(payload?.admin_graphql_api_id || "").startsWith("gid://shopify/Order/")
    ? payload.admin_graphql_api_id
    : payload?.id
      ? `gid://shopify/Order/${payload.id}`
      : null;
const campaignView = (record) =>
  record
    ? { ...record, id: record.id, config: readRewardCampaign(record) }
    : null;

export async function getRewardCampaign(shop) {
  const { campaigns } = await rewardCollections();
  return campaignView(await campaigns.findOne({ shop }));
}
export async function saveRewardCampaign(shop, config) {
  const { campaigns } = await rewardCollections();
  const data = serializeRewardCampaign(normalizeRewardCampaign(config));
  await campaigns.updateOne(
    { shop },
    {
      $set: { ...data, updatedAt: new Date() },
      $setOnInsert: { id: randomUUID(), shop, createdAt: new Date() },
    },
    { upsert: true },
  );
  return getRewardCampaign(shop);
}

export async function enqueuePostPurchaseReward({ shop, payload }) {
  const id = orderGid(payload);
  if (!id) return;
  const { campaigns, jobs, rewards } = await rewardCollections();
  const paid = String(payload?.financial_status || "").toUpperCase() === "PAID";
  const codes = Array.isArray(payload?.discount_codes)
    ? payload.discount_codes
        .map((item) => String(item?.code || "").trim())
        .filter(Boolean)
    : [];
  // A code is redeemed only after the order has actually been paid. Shopify
  // can deliver orders/create before payment is complete or for cancelled
  // checkouts, neither of which should consume a customer's reward.
  if (paid && codes.length)
    await rewards.updateMany(
      { shop, discountCode: { $in: codes }, status: "ISSUED" },
      {
        $set: {
          status: "REDEEMED",
          redeemedOrderId: id,
          redeemedAt: new Date(),
          updatedAt: new Date(),
        },
      },
    );
  const campaign = await campaigns.findOne({ shop, enabled: true });
  if (!campaign) return;
  const config = readRewardCampaign(campaign);
  // Wait for orders/updated to enqueue a paid-order campaign. Otherwise a
  // pending order could be permanently skipped before payment settles.
  if (config.requirePaidOrder && !paid) return;
  await jobs.updateOne(
    { shop, campaignId: campaign.id, shopifyOrderId: id },
    {
      $setOnInsert: {
        id: randomUUID(),
        shop,
        campaignId: campaign.id,
        shopifyOrderId: id,
        status: "PENDING",
        attempts: 0,
        nextAttemptAt: new Date(),
        createdAt: new Date(),
      },
      $set: { updatedAt: new Date() },
    },
    { upsert: true },
  );

  // Shopify can send orders/create before its Admin API reports the final
  // financial state. If that first attempt was skipped or deferred, the paid
  // orders/updated delivery must make the same idempotent job runnable again.
  // Without this, a perfectly valid paid order can remain skipped forever.
  if (paid) {
    await jobs.updateOne(
      {
        shop,
        campaignId: campaign.id,
        shopifyOrderId: id,
        status: { $in: ["PENDING", "RETRY", "SKIPPED"] },
      },
      {
        $set: {
          status: "PENDING",
          attempts: 0,
          nextAttemptAt: new Date(),
          lockedAt: null,
          lastError: null,
          updatedAt: new Date(),
        },
      },
    );
  }
}

export async function listRewardActivity(shop, take = 50) {
  const { jobs, rewards } = await rewardCollections();
  const [campaign, rewardRows, jobRows] = await Promise.all([
    getRewardCampaign(shop),
    rewards.find({ shop }).sort({ createdAt: -1 }).limit(take).toArray(),
    jobs.find({ shop }).sort({ updatedAt: -1 }).limit(10).toArray(),
  ]);
  return {
    campaign,
    rewards: rewardRows.map(stripId),
    jobs: jobRows.map(stripId),
  };
}
export async function purgeCustomerRewardData({ shop, payload }) {
  const raw = String(
    payload?.customer?.admin_graphql_api_id || payload?.customer?.id || "",
  );
  if (!raw) return;
  const { rewards } = await rewardCollections();
  await rewards.deleteMany({
    shop,
    customerId: raw.startsWith("gid://")
      ? raw
      : `gid://shopify/Customer/${raw}`,
  });
}
export async function purgeShopRewardData(shop) {
  const { campaigns, jobs, rewards, emailSettings } = await rewardCollections();
  await Promise.all([
    campaigns.deleteMany({ shop }),
    jobs.deleteMany({ shop }),
    rewards.deleteMany({ shop }),
    emailSettings.deleteMany({ shop }),
  ]);
  await prisma.analyticsOrder.deleteMany({ where: { shop } });
  await prisma.session.deleteMany({ where: { shop } });
}

// Background work always uses an offline session. If a deployment or database
// reset removes it, pause the affected work until the merchant opens the app
// again instead of consuming all retry attempts.
export async function resumeRewardJobsForShop(shop) {
  const { jobs } = await rewardCollections();
  const offlineSession = await prisma.session.findFirst({
    where: { shop, isOnline: false },
    select: { id: true },
  });

  if (!offlineSession) {
    await jobs.updateMany(
      {
        shop,
        lastError: { $regex: "Could not find a session for shop", $options: "i" },
      },
      {
        $set: {
          status: "WAITING_FOR_SHOPIFY_SESSION",
          lastError: SHOPIFY_SESSION_RECONNECT_MESSAGE,
          lockedAt: null,
          updatedAt: new Date(),
        },
      },
    );
    return false;
  }

  await jobs.updateMany(
    { shop, status: "WAITING_FOR_SHOPIFY_SESSION" },
    {
      $set: {
        status: "RETRY",
        attempts: 0,
        nextAttemptAt: new Date(),
        lastError: null,
        lockedAt: null,
        updatedAt: new Date(),
      },
    },
  );
  return true;
}

export async function processDueRewardJobs({ limit = 25 } = {}) {
  const { jobs } = await rewardCollections();
  const now = new Date();
  let processed = 0;
  const availableStatuses = ["PENDING", "RETRY"];
  if (isAppEmailConfigured())
    availableStatuses.push("WAITING_FOR_APP_EMAIL_CONFIGURATION");
  const candidates = await jobs
    .find({ status: { $in: availableStatuses }, nextAttemptAt: { $lte: now } })
    .sort({ nextAttemptAt: 1 })
    .limit(limit)
    .toArray();
  for (const candidate of candidates) {
    const job = await jobs.findOneAndUpdate(
      { id: candidate.id, status: { $in: availableStatuses } },
      {
        $set: { status: "PROCESSING", lockedAt: now, updatedAt: now },
        $inc: { attempts: 1 },
      },
      { returnDocument: "after" },
    );
    if (!job) continue;
    processed += 1;
    try {
      await processJob(stripId(job));
    } catch (error) {
      await failJob(job.id, job.attempts, error);
    }
  }
  return { processed };
}

async function processJob(job) {
  const { campaigns, jobs, rewards } = await rewardCollections();
  const campaign = await campaigns.findOne({ id: job.campaignId });
  if (!campaign?.enabled)
    return finish(jobs, job.id, "SKIPPED", "Campaign is disabled.");
  const config = readRewardCampaign(campaign);
  let admin;
  try {
    ({ admin } = await unauthenticated.admin(job.shop));
  } catch (error) {
    if (missingShopSession(error))
      return finish(
        jobs,
        job.id,
        "WAITING_FOR_SHOPIFY_SESSION",
        SHOPIFY_SESSION_RECONNECT_MESSAGE,
      );
    throw error;
  }
  const { order, store } = await loadOrder(admin, job.shopifyOrderId);
  if (!order) throw new Error("Order was not found.");
  if (config.requirePaidOrder && order.displayFinancialStatus !== "PAID")
    return waitForPayment(jobs, job.id);
  if (!order.customer?.id)
    return finish(jobs, job.id, "SKIPPED", "Order has no customer to bind the reward to.");
  const recipients = buildRewardEmailRecipients({
    orderEmail: order.email,
    customerEmail: order.customer.defaultEmailAddress?.emailAddress,
    storeEmail: store?.email,
  });
  if (!recipients.to.length)
    return finish(jobs, job.id, "SKIPPED", "Order has no customer email.");
  if (!eligible(order, config))
    return finish(
      jobs,
      job.id,
      "SKIPPED",
      "Order does not match selected eligibility.",
    );
  if (
    !config.repeatAfterRewardRedemption &&
    (await rewards.findOne({
      shop: job.shop,
      redeemedOrderId: job.shopifyOrderId,
      status: "REDEEMED",
    }))
  )
    return finish(jobs, job.id, "SKIPPED", "Repeat rewards are disabled.");
  let reward = await rewards.findOne({
    shop: job.shop,
    campaignId: job.campaignId,
    sourceOrderId: job.shopifyOrderId,
  });
  if (!reward) reward = await reserve(rewards, job, config, order.customer.id);
  if (reward.status === "CREATING")
    reward = await createDiscount(
      admin,
      rewards,
      reward,
      config,
      order.customer.id,
    );
  if (reward.emailStatus !== "SENT") {
    const result = await sendRewardEmail({
      to: recipients.to,
      cc: recipients.cc,
      code: reward.discountCode,
      percentage: config.discountPercentage,
      expiresAt: reward.expiresAt,
      shop: store?.name || job.shop,
    });
    if (!result.sent) {
      await rewards.updateOne(
        { id: reward.id },
        { $set: { emailStatus: "PENDING_APP_CONFIGURATION" } },
      );
      return finish(
        jobs,
        job.id,
        "WAITING_FOR_APP_EMAIL_CONFIGURATION",
        "Configure the app email provider.",
      );
    }
    await rewards.updateOne(
      { id: reward.id },
      { $set: { emailStatus: "SENT", emailSentAt: new Date() } },
    );
  }
  return finish(jobs, job.id, "SUCCEEDED", null);
}

async function reserve(rewards, job, config, customerId) {
  const expiresAt = new Date(Date.now() + config.validForDays * 86400000);
  const reward = {
    id: randomUUID(),
    shop: job.shop,
    campaignId: job.campaignId,
    sourceOrderId: job.shopifyOrderId,
    customerId,
    discountCode: `${config.codePrefix}${Math.round(config.discountPercentage)}-${randomBytes(5).toString("hex").toUpperCase()}`,
    status: "CREATING",
    emailStatus: "PENDING",
    expiresAt,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await rewards.insertOne(reward);
  return reward;
}
async function createDiscount(admin, rewards, reward, config, customerId) {
  const conflict = await getDiscountCodeConflict(admin, reward.discountCode);
  if (conflict.graphqlErrors?.length)
    throw new Error(
      conflict.graphqlErrors.map((item) => item.message).join(" | ") ||
        "Shopify could not check the generated discount code.",
    );
  if (conflict.exists) {
    if (!conflict.tags.includes("discount-bundle-app-reward")) {
      await rewards.deleteOne({ id: reward.id });
      throw new Error("Generated code collided with an existing store code.");
    }
    await rewards.updateOne(
      { id: reward.id },
      { $set: { status: "ISSUED", shopifyDiscountNodeId: conflict.id } },
    );
    return { ...reward, status: "ISSUED", shopifyDiscountNodeId: conflict.id };
  }
  const response = await admin.graphql(
    `mutation CreatePostPurchaseReward($basicCodeDiscount: DiscountCodeBasicInput!) { discountCodeBasicCreate(basicCodeDiscount: $basicCodeDiscount) { codeDiscountNode { id } userErrors { message } } }`,
    {
      variables: {
        basicCodeDiscount: {
          title: `Post-purchase reward ${reward.discountCode}`,
          code: reward.discountCode,
          startsAt: new Date().toISOString(),
          endsAt: reward.expiresAt.toISOString(),
          context: { customers: { add: [customerId] } },
          customerGets: {
            value: { percentage: config.discountPercentage / 100 },
            items:
              config.targetMode === "products"
                ? { products: { productsToAdd: config.targetProductIds } }
                : config.targetMode === "collections"
                  ? { collections: { add: config.targetCollectionIds } }
                  : { all: true },
          },
          usageLimit: 1,
          appliesOncePerCustomer: true,
          tags: ["discount-bundle-app-reward"],
        },
      },
    },
  );
  const json = await response.json();
  const payload = json.data?.discountCodeBasicCreate;
  const message = [...(json.errors || []), ...(payload?.userErrors || [])]
    .map((item) => item.message)
    .join(" | ");
  if (message || !payload?.codeDiscountNode?.id)
    throw new Error(message || "Shopify did not create the discount.");
  await rewards.updateOne(
    { id: reward.id },
    {
      $set: {
        status: "ISSUED",
        shopifyDiscountNodeId: payload.codeDiscountNode.id,
      },
    },
  );
  return {
    ...reward,
    status: "ISSUED",
    shopifyDiscountNodeId: payload.codeDiscountNode.id,
  };
}
async function loadOrder(admin, id) {
  const response = await admin.graphql(
    `query RewardOrder($id: ID!) { shop { name email primaryDomain { url } } order(id: $id) { id email displayFinancialStatus customer { id defaultEmailAddress { emailAddress } } lineItems(first: 250) { nodes { product { id collections(first: 250) { nodes { id } } } } } } }`,
    { variables: { id } },
  );
  const json = await response.json();
  if (json.errors?.length)
    throw new Error(json.errors.map((item) => item.message).join(" | "));
  return { order: json.data?.order || null, store: json.data?.shop || null };
}
function eligible(order, config) {
  if (config.targetMode === "all") return true;
  const productIds = new Set(
    order.lineItems?.nodes?.map((line) => line.product?.id).filter(Boolean),
  );
  if (config.targetMode === "products")
    return config.targetProductIds.some((id) => productIds.has(id));
  const collectionIds = new Set(
    order.lineItems?.nodes?.flatMap(
      (line) => line.product?.collections?.nodes?.map((item) => item.id) || [],
    ),
  );
  return config.targetCollectionIds.some((id) => collectionIds.has(id));
}
async function finish(jobs, id, status, lastError) {
  await jobs.updateOne(
    { id },
    { $set: { status, lastError, lockedAt: null, updatedAt: new Date() } },
  );
}
async function waitForPayment(jobs, id) {
  // Do not terminally skip an order merely because Shopify's webhook reached
  // us before the Admin API reflects the successful payment. The next paid
  // order update resets this job for immediate processing; the worker also
  // retries it as a safety net when that delivery is delayed.
  await jobs.updateOne(
    { id },
    {
      $set: {
        status: "RETRY",
        attempts: 0,
        lastError: "Waiting for Shopify to confirm payment.",
        lockedAt: null,
        nextAttemptAt: new Date(Date.now() + 60_000),
        updatedAt: new Date(),
      },
    },
  );
}
async function failJob(id, attempts, error) {
  const { jobs } = await rewardCollections();
  const final = attempts >= MAX_ATTEMPTS;
  await jobs.updateOne(
    { id },
    {
      $set: {
        status: final ? "FAILED" : "RETRY",
        lastError: (error instanceof Error
          ? error.message
          : String(error)
        ).slice(0, 1000),
        lockedAt: null,
        nextAttemptAt: new Date(
          Date.now() +
            Math.min(60000 * 2 ** Math.max(0, attempts - 1), 3600000),
        ),
        updatedAt: new Date(),
      },
    },
  );
}
function stripId(value) {
  const copy = { ...value };
  delete copy._id;
  return copy;
}
