import nodemailer from "nodemailer";
import { getMerchantEmailTransportSettings } from "./merchant-email-settings.server.js";

/** Sends through the SMTP account supplied by the merchant for this shop. */
export async function sendRewardEmail({ to, code, percentage, expiresAt, shop }) {
  const settings = await getMerchantEmailTransportSettings(shop);
  if (!settings) return { sent: false, reason: "email_not_configured" };
  const transporter = nodemailer.createTransport({ host: settings.smtpHost, port: settings.smtpPort, secure: settings.smtpSecure, auth: { user: settings.smtpUsername, pass: settings.smtpPassword } });
  const from = settings.fromName ? `${settings.fromName} <${settings.fromEmail}>` : settings.fromEmail;
  const expiry = expiresAt ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(expiresAt) : "the stated expiry date";
  await transporter.sendMail({ from, to, replyTo: settings.replyTo || undefined, subject: `Your ${percentage}% reward from ${shop}`, html: `<p>Thank you for your order.</p><p>Use code <strong>${escapeHtml(code)}</strong> for ${percentage}% off your next purchase.</p><p>This code is personal to you and expires ${escapeHtml(expiry)}.</p>` });
  return { sent: true };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character]);
}
