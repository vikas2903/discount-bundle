import { recordOrderAnalytics } from "../services/order-analytics.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server";

export const loader = webhookHealth;
export const action = createWebhookAction(["orders/updated"], {
  onPayload: async (context) => {
    // Reward creation is intentionally independent of this webhook. It runs
    // from orders/create so COD and prepaid customers are notified as soon as
    // the order is placed. Updates only refresh analytics for installations
    // that still have this legacy subscription registered.
    try {
      await recordOrderAnalytics(context);
    } catch (error) {
      console.error("[analytics] order webhook storage failed", { name: error?.name, code: error?.code });
    }
  },
});
