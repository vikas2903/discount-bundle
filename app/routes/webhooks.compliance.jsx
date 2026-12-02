import { purgeCustomerRewardData, purgeShopRewardData } from "../services/post-purchase-rewards.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server.js";

export const loader = webhookHealth;

export const action = createWebhookAction(["customers/data_request", "customers/redact", "shop/redact"], {
  onPayload: ({ topic, shop, payload }) => {
    if (topic === "customers/redact") return purgeCustomerRewardData({ shop, payload });
    if (topic === "shop/redact") return purgeShopRewardData(shop);
  },
});
