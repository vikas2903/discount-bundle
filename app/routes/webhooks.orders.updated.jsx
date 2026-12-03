import { recordOrderAnalytics } from "../services/order-analytics.server";
import { enqueuePostPurchaseReward, processDueRewardJobs } from "../services/post-purchase-rewards.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server";

export const loader = webhookHealth;
export const action = createWebhookAction(["orders/updated"], {
  onPayload: async (context) => {
    await enqueuePostPurchaseReward(context);
    // Payment commonly changes after orders/create. Process the reward as
    // soon as Shopify sends the paid order update.
    await processDueRewardJobs({ limit: 1 });
    try {
      await recordOrderAnalytics(context);
    } catch (error) {
      console.error("[analytics] order webhook storage failed", { name: error?.name, code: error?.code });
    }
  },
});
