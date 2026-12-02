import { purgeCustomerRewardData } from "../services/post-purchase-rewards.server";
import { createWebhookAction, webhookHealth } from "../utils/webhooks.server.js";

export const loader = webhookHealth;

export const action = createWebhookAction(["customers/redact"], {
  onPayload: purgeCustomerRewardData,
});
