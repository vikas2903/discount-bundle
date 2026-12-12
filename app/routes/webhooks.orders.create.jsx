import { recordOrderAnalytics } from "../services/order-analytics.server";
import { processRewardForOrder } from "../services/post-purchase-rewards.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server";

export const loader = webhookHealth;
export const action = createWebhookAction(["orders/create"], {
  onPayload: async (context) => {
    // This is the only reward trigger. Shopify sends it when the order is
    // created, so prepaid and COD orders both receive their reward without
    // waiting for an order-status or payment-status update webhook. The queue
    // is idempotent, and the protected worker route can retry transient work.
    // A temporary database failure deliberately triggers Shopify's normal
    // webhook retry behaviour.
    await processRewardForOrder(context);
    try {
      await recordOrderAnalytics(context);
    } catch (error) {
      console.error("[analytics] order webhook storage failed", { name: error?.name, code: error?.code });
    }
  },
});
