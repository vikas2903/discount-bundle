import { MongoClient } from "mongodb";

let indexesReady;

export async function rewardCollections() {
  const url = process.env.MONGO_DB_URL?.trim();

  if (!url) throw new Error("MONGO_DB_URL is required for post-purchase rewards.");

  if (!global.rewardMongoClient) {
    const client = new MongoClient(url);
    // Cache only a connected client. A failed TLS handshake otherwise leaves
    // a closed client in memory and prevents later retry attempts.
    try {
      await client.connect();
      global.rewardMongoClient = client;
    } catch (error) {
      await client.close().catch(() => {});
      throw error;
    }
  }


  const db = global.rewardMongoClient.db(process.env.MONGO_DB_NAME?.trim() || "discount_bundle_rewards");
  const collections = {
    campaigns: db.collection("reward_campaigns"), jobs: db.collection("reward_jobs"),
    rewards: db.collection("reward_redemptions"), emailSettings: db.collection("merchant_email_settings"),
  };
  if (!indexesReady) {
    indexesReady = Promise.all([
      collections.campaigns.createIndex({ shop: 1 }, { unique: true }),
      collections.jobs.createIndex({ shop: 1, campaignId: 1, shopifyOrderId: 1 }, { unique: true }),
      collections.jobs.createIndex({ status: 1, nextAttemptAt: 1 }),
      collections.rewards.createIndex({ shop: 1, sourceOrderId: 1, campaignId: 1 }, { unique: true }),
      collections.rewards.createIndex({ shop: 1, discountCode: 1 }, { unique: true }),
      collections.emailSettings.createIndex({ shop: 1 }, { unique: true }),
    ]);
  }
  await indexesReady;
  return collections;
}
