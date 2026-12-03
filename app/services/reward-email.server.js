import nodemailer from "nodemailer";

// One app-owned SMTP server is configured by the app operator in environment
// variables. Merchants never provide or store SMTP credentials in the app.
export function getAppEmailStatus() {
  const missing = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM_EMAIL"].filter((key) => !process.env[key]?.trim());
  return { configured: missing.length === 0, missing };
}

export function isAppEmailConfigured() {
  return getAppEmailStatus().configured;
}

export async function sendRewardEmail({ to, cc, code, percentage, expiresAt, shop }) {
  const status = getAppEmailStatus();
  if (!status.configured) return { sent: false, reason: `missing_email_server_config:${status.missing.join(",")}` };
  const testRecipient = getDevelopmentTestRecipient();
  const recipient = testRecipient || to;
  const port = Number(process.env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure: String(process.env.SMTP_SECURE || (port === 465 ? "true" : "false")).toLowerCase() === "true",
    auth: { user: process.env.SMTP_USER.trim(), pass: process.env.SMTP_PASSWORD },
  });
  const fromEmail = process.env.SMTP_FROM_EMAIL.trim();
  const fromName = process.env.SMTP_FROM_NAME?.trim() || "Your store rewards";
  const expiry = expiresAt ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(expiresAt) : "the stated expiry date";
  await transporter.sendMail({
    from: `${fromName} <${fromEmail}>`,
    to: recipient,
    // The local test override never sends a copy to a customer or store.
    cc: testRecipient ? undefined : (validEmail(cc) ? cc : undefined),
    subject: `Your ${percentage}% off coupon code`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#172033"><h2>Thank you for your order</h2><p>Here is your exclusive coupon for your next purchase:</p><p style="padding:16px;background:#f1f5f9;border-radius:8px;font-size:22px;font-weight:700;letter-spacing:1px">${escapeHtml(code)}</p><p>Use this code to get <strong>${escapeHtml(percentage)}% off</strong> your next order.</p><p>This single-use code is reserved for your customer account and expires ${escapeHtml(expiry)}.</p><p>See you again soon!</p></div>`,
  });
  return { sent: true, testRecipientOverride: Boolean(testRecipient) };
}

function getDevelopmentTestRecipient() {
  const recipient = process.env.REWARD_EMAIL_TEST_RECIPIENT?.trim();
  if (process.env.NODE_ENV === "production" || !validEmail(recipient)) return null;
  return recipient;
}

function validEmail(value) { return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character]); }
