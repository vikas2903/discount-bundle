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
const SHOPIFY_SESSION_RETRY_DELAY_MS = 5 * 60_000;
const SHOPIFY_SESSION_RECONNECT_MESSAGE =
  "Shopify connection is being retried automatically. If this continues, reconnect the app from Shopify Admin.";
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
  const codes = Array.isArray(payload?.discount_codes)
    ? payload.discount_codes
        .map((item) => String(item?.code || "").trim())
        .filter(Boolean)
    : [];
  if (codes.length)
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
}

export async function processRewardForOrder(context) {
  await enqueuePostPurchaseReward(context);
  const id = orderGid(context.payload);
  if (!id) return;
  await processDueRewardJobs({
    limit: 1,
    shop: context.shop,
    shopifyOrderId: id,
  });
}

export async function listRewardActivity(shop, {
  page = 1,
  take = 20,
  status = "all",
  delivery = "all",
  search = "",
} = {}) {
  const { jobs, rewards } = await rewardCollections();
  const rewardFilter = { shop };
  if (["CREATING", "ISSUED", "REDEEMED"].includes(status)) {
    rewardFilter.status = status;
  }
  if (["PENDING", "PENDING_APP_CONFIGURATION", "SENT"].includes(delivery)) {
    rewardFilter.emailStatus = delivery;
  }
  const normalizedSearch = String(search || "").trim().slice(0, 64);
  if (normalizedSearch) {
    rewardFilter.discountCode = {
      $regex: escapeRegExp(normalizedSearch),
      $options: "i",
    };
  }
  const pageSize = Math.min(Math.max(Number(take) || 20, 1), 100);
  const currentPage = Math.max(Number(page) || 1, 1);
  const [campaign, rewardCount, rewardRows, jobRows, issuedCount, redeemedCount] = await Promise.all([
    getRewardCampaign(shop),
    rewards.countDocuments(rewardFilter),
    rewards.find(rewardFilter).sort({ createdAt: -1 }).skip((currentPage - 1) * pageSize).limit(pageSize).toArray(),
    jobs.find({ shop }).sort({ updatedAt: -1 }).limit(50).toArray(),
    rewards.countDocuments({ shop, status: "ISSUED" }),
    rewards.countDocuments({ shop, status: "REDEEMED" }),
  ]);
  return {
    campaign,
    rewards: rewardRows.map(stripId),
    jobs: jobRows.map(stripId),
    rewardCount,
    rewardPage: currentPage,
    rewardPageCount: Math.max(1, Math.ceil(rewardCount / pageSize)),
    rewardFilters: { status, delivery, search: normalizedSearch },
    rewardSummary: { issued: issuedCount, redeemed: redeemedCount },
  };
}

// Customer details are intentionally not copied into the reward database.
// The merchant dashboard loads them from Shopify only for the visible page.
export async function getRewardOrderDetails(admin, rewards = []) {
  const ids = [...new Set(rewards.map((reward) => reward.sourceOrderId).filter((id) => String(id || "").startsWith("gid://shopify/Order/")))];
  if (!ids.length) return [];
  try {
    const response = await admin.graphql(
      `query RewardDashboardOrders($ids: [ID!]!) { nodes(ids: $ids) { ... on Order { id name email customer { firstName lastName defaultEmailAddress { emailAddress } } } } }`,
      { variables: { ids } },
    );
    const json = await response.json();
    if (json.errors?.length) return [];
    return (json.data?.nodes || []).filter(Boolean).map((order) => ({
      sourceOrderId: order.id,
      orderName: order.name || "Order",
      customerName: [order.customer?.firstName, order.customer?.lastName].filter(Boolean).join(" ") || "Customer",
      customerEmail: order.email || order.customer?.defaultEmailAddress?.emailAddress || "",
    }));
  } catch {
    // Dashboard activity remains useful even when a store temporarily blocks
    // an order/customer lookup or Shopify is unavailable.
    return [];
  }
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

export async function processDueRewardJobs({
  limit = 25,
  shop,
  shopifyOrderId,
} = {}) {
  const { jobs } = await rewardCollections();
  const now = new Date();
  let processed = 0;
  // Background workers retry a missing offline session. A merchant opening the
  // app can speed this up through resumeRewardJobsForShop, but it is never a
  // requirement for a normal live-store order flow.
  const availableStatuses = ["PENDING", "RETRY", "WAITING_FOR_SHOPIFY_SESSION"];
  if (isAppEmailConfigured())
    availableStatuses.push("WAITING_FOR_APP_EMAIL_CONFIGURATION");
  const filter = {
    status: { $in: availableStatuses },
    nextAttemptAt: { $lte: now },
  };
  if (shop) filter.shop = shop;
  if (shopifyOrderId) filter.shopifyOrderId = shopifyOrderId;
  const candidates = await jobs
    .find(filter)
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
    if (missingShopSession(error)) return waitForShopifySession(jobs, job.id);
    throw error;
  }
  const { order, store } = await loadOrder(admin, job.shopifyOrderId);
  if (!order) throw new Error("Order was not found.");
  if (!order.customer?.id)
    return finish(jobs, job.id, "SKIPPED", "Order has no customer to bind the reward to.");
  const recipients = buildRewardEmailRecipients({
    orderEmail: order.email,
    customerEmail: order.customer.defaultEmailAddress?.emailAddress,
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
      code: reward.discountCode,
      percentage: config.discountPercentage,
      expiresAt: reward.expiresAt,
      storeName: store?.name || job.shop,
      storeUrl: store?.primaryDomain?.url || null,
      orderName: order.name,
      customerName: [order.customer.firstName, order.customer.lastName]
        .filter(Boolean)
        .join(" "),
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
    `query RewardOrder($id: ID!) { shop { name primaryDomain { url } } order(id: $id) { id name email displayFinancialStatus customer { id firstName lastName defaultEmailAddress { emailAddress } } lineItems(first: 250) { nodes { product { id collections(first: 250) { nodes { id } } } } } } }`,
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
async function waitForShopifySession(jobs, id) {
  await jobs.updateOne(
    { id },
    {
      $set: {
        status: "WAITING_FOR_SHOPIFY_SESSION",
        attempts: 0,
        lastError: SHOPIFY_SESSION_RECONNECT_MESSAGE,
        lockedAt: null,
        nextAttemptAt: new Date(Date.now() + SHOPIFY_SESSION_RETRY_DELAY_MS),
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

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
