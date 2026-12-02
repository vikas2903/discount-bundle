import { recordOrderAnalytics } from "../services/order-analytics.server";
import { enqueuePostPurchaseReward } from "../services/post-purchase-rewards.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server";

export const loader = webhookHealth;
export const action = createWebhookAction(["orders/updated"], {
  onPayload: async (context) => {
    await enqueuePostPurchaseReward(context);
    try {
      await recordOrderAnalytics(context);
    } catch (error) {
      console.error("[analytics] order webhook storage failed", { name: error?.name, code: error?.code });
    }
  },
});
