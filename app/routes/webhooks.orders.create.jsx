import { recordOrderAnalytics } from "../services/order-analytics.server";
import { enqueuePostPurchaseReward, processDueRewardJobs } from "../services/post-purchase-rewards.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server";

export const loader = webhookHealth;
export const action = createWebhookAction(["orders/create"], {
  onPayload: async (context) => {
    // The reward queue is idempotent and is required for the merchant-facing
    // feature, so a temporary database failure deliberately triggers Shopify's
    // normal webhook retry behaviour.
    await enqueuePostPurchaseReward(context);
    // Process the newly queued paid order immediately. The protected worker
    // route remains available for retrying transient failures in production.
    await processDueRewardJobs({ limit: 1 });
    try {
      await recordOrderAnalytics(context);
    } catch (error) {
      console.error("[analytics] order webhook storage failed", { name: error?.name, code: error?.code });
    }
  },
});
