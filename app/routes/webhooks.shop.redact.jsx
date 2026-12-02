import { purgeShopRewardData } from "../services/post-purchase-rewards.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server.js";

export const loader = webhookHealth;

export const action = createWebhookAction(["shop/redact"], {
  onPayload: ({ shop }) => purgeShopRewardData(shop),
});
