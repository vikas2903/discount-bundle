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

export function buildRewardEmailRecipients({ orderEmail, customerEmail }) {
  // One reward belongs to one customer. The checkout email is the address the
  // shopper actively chose for this order; the account email is only a fallback.
  const recipient = uniqueEmailAddresses([orderEmail, customerEmail])[0];
  return { to: recipient ? [recipient] : [] };
}

export async function sendRewardEmail({ to, code, percentage, expiresAt, storeName, storeUrl, orderName, customerName }) {
  const status = getAppEmailStatus();
  if (!status.configured) return { sent: false, reason: `missing_email_server_config:${status.missing.join(",")}` };
  const testRecipient = getDevelopmentTestRecipient();
  const recipients = testRecipient ? [testRecipient] : uniqueEmailAddresses(Array.isArray(to) ? to : [to]);
  if (!recipients.length) throw new Error("No valid reward email recipient was provided.");
  const port = Number(process.env.SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST.trim(),
    port,
    secure: String(process.env.SMTP_SECURE || (port === 465 ? "true" : "false")).toLowerCase() === "true",
    auth: { user: process.env.SMTP_USER.trim(), pass: process.env.SMTP_PASSWORD },
  });
  const content = buildRewardEmailContent({ code, percentage, expiresAt, storeName, storeUrl, orderName, customerName });
  const fromEmail = process.env.SMTP_FROM_EMAIL.trim();
  const fromName = `${content.storeName} Rewards`;
  await transporter.sendMail({
    from: `${fromName} <${fromEmail}>`,
    to: recipients,
    subject: `${content.storeName} — your ${content.percentage}% thank-you reward`,
    text: content.text,
    html: content.html,
  });
  return { sent: true, testRecipientOverride: Boolean(testRecipient) };
}

function buildLegacyRewardEmailContent({ code, percentage, expiresAt, storeName, storeUrl, orderName, customerName }) {
  const brand = String(storeName || "Your store").trim() || "Your store";
  const safeUrl = validStoreUrl(storeUrl);
  const storeDomain = safeUrl ? new URL(safeUrl).host : null;
  const expiry = expiresAt ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(expiresAt)) : "the stated expiry date";
  const displayOrder = String(orderName || "").trim();
  const greeting = String(customerName || "").trim() || "there";
  const reason = displayOrder
    ? `You received this thank-you reward because you placed <strong>${escapeHtml(displayOrder)}</strong> at ${escapeHtml(brand)}.`
    : `You received this thank-you reward after your recent order at ${escapeHtml(brand)}.`;
  const orderText = displayOrder ? ` for ${displayOrder}` : "";
  const shopLink = safeUrl
    ? `<a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:13px 20px;border-radius:8px;background:#008060;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;">Shop ${escapeHtml(brand)}</a>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f3f7f5;font-family:Arial,Helvetica,sans-serif;color:#172554;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f3f7f5;"><tr><td align="center" style="padding:32px 16px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;background:#ffffff;border:1px solid #dce7e2;border-radius:16px;overflow:hidden;"><tr><td style="padding:28px 34px;background:linear-gradient(135deg,#064e3b,#008060);color:#ffffff;"><div style="font-size:12px;line-height:18px;letter-spacing:1.5px;text-transform:uppercase;color:#bbf7d0;font-weight:700;">Thank-you reward</div><div style="margin-top:8px;font-size:25px;line-height:32px;font-weight:700;">${escapeHtml(brand)}</div>${storeDomain ? `<div style="margin-top:5px;font-size:14px;color:#d1fae5;">${escapeHtml(storeDomain)}</div>` : ""}</td></tr><tr><td style="padding:34px;"><p style="margin:0 0 12px;font-size:18px;line-height:27px;font-weight:700;">Hi ${escapeHtml(greeting)},</p><p style="margin:0 0 22px;font-size:16px;line-height:25px;color:#475569;">${reason}</p><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 24px;background:#f8fafc;border:1px solid #dbe7e1;border-radius:12px;"><tr><td style="padding:20px 22px;"><div style="font-size:12px;line-height:18px;letter-spacing:1px;text-transform:uppercase;color:#64748b;font-weight:700;">Your personal reward</div><div style="margin:9px 0 12px;padding:15px 16px;border-radius:8px;background:#e6f4ef;color:#064e3b;font-family:monospace;font-size:24px;line-height:30px;font-weight:700;letter-spacing:.5px;word-break:break-all;">${escapeHtml(code)}</div><div style="font-size:16px;line-height:24px;color:#172554;"><strong>${escapeHtml(percentage)}% off</strong> your next order</div></td></tr></table><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px;"><tr><td width="50%" style="padding:0 12px 0 0;vertical-align:top;"><div style="font-size:12px;line-height:18px;text-transform:uppercase;letter-spacing:.8px;color:#64748b;font-weight:700;">Earned from</div><div style="margin-top:4px;font-size:15px;line-height:22px;color:#172554;font-weight:700;">${escapeHtml(displayOrder || "Your recent order")}</div></td><td width="50%" style="padding:0;vertical-align:top;"><div style="font-size:12px;line-height:18px;text-transform:uppercase;letter-spacing:.8px;color:#64748b;font-weight:700;">Expires</div><div style="margin-top:4px;font-size:15px;line-height:22px;color:#172554;font-weight:700;">${escapeHtml(expiry)}</div></td></tr></table><p style="margin:0 0 22px;font-size:14px;line-height:21px;color:#64748b;">This code is reserved for your customer account, can be used once${orderText}, and cannot be shared.</p>${shopLink ? `<div style="text-align:center;">${shopLink}</div>` : ""}</td></tr><tr><td style="padding:20px 34px;border-top:1px solid #e2e8f0;background:#fbfcfc;"><p style="margin:0;font-size:12px;line-height:18px;color:#64748b;">Sent by ${escapeHtml(brand)}${storeDomain ? ` · ${escapeHtml(storeDomain)}` : ""}</p></td></tr></table></td></tr></table></body></html>`;
  const text = `Hi ${greeting},\n\nYou received this thank-you reward${displayOrder ? ` because you placed ${displayOrder}` : " after your recent order"} at ${brand}.\n\nYour personal code: ${code}\n${percentage}% off your next order\nExpires: ${expiry}\n\nThis code is reserved for your customer account and can be used once.${safeUrl ? `\n\nShop: ${safeUrl}` : ""}`;
  return { storeName: brand, percentage, html, text };
}

export function buildRewardEmailContent(input) {
  // Keep the previous design available only as an emergency rollback switch.
  // The compact layout is the default for every development and live reward.
  if (process.env.REWARD_EMAIL_TEMPLATE === "legacy") {
    return buildLegacyRewardEmailContent(input);
  }

  return buildCompactRewardEmailContent(input);
}

function buildCompactRewardEmailContent({ code, percentage, expiresAt, storeName, storeUrl, orderName, customerName }) {
  const brand = String(storeName || "Your store").trim() || "Your store";
  const safeUrl = validStoreUrl(storeUrl);
  const storeDomain = safeUrl ? new URL(safeUrl).host : null;
  const expiry = expiresAt
    ? new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date(expiresAt))
    : "the stated expiry date";
  const greeting = String(customerName || "").trim() || "there";
  const displayOrder = String(orderName || "").trim();
  const orderDetail = displayOrder ? `Order ${escapeHtml(displayOrder)}` : "your recent order";
  const shopLink = safeUrl
    ? `<p style="margin:22px 0 0;"><a href="${escapeHtml(safeUrl)}" style="display:inline-block;padding:12px 18px;border-radius:7px;background:#007a5e;color:#ffffff;text-decoration:none;font-weight:700;">Shop ${escapeHtml(brand)}</a></p>`
    : "";
  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f4f7f6;font-family:Arial,Helvetica,sans-serif;color:#1f2937;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:24px 12px;"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#ffffff;border:1px solid #d9e6e1;border-radius:12px;overflow:hidden;"><tr><td style="padding:20px 24px;background:#007a5e;color:#ffffff;"><div style="font-size:20px;line-height:28px;font-weight:700;">${escapeHtml(brand)}</div>${storeDomain ? `<div style="margin-top:3px;font-size:13px;color:#d1fae5;">${escapeHtml(storeDomain)}</div>` : ""}</td></tr><tr><td style="padding:24px;"><p style="margin:0 0 10px;font-size:17px;line-height:25px;font-weight:700;">Hi ${escapeHtml(greeting)},</p><p style="margin:0 0 18px;font-size:15px;line-height:23px;color:#475569;">Thanks for ${orderDetail}. Here is your personal reward for your next order.</p><div style="padding:16px;border:1px solid #b7ddcf;border-radius:9px;background:#f0fdf7;text-align:center;"><div style="font-size:12px;line-height:18px;color:#38705e;font-weight:700;text-transform:uppercase;letter-spacing:.7px;">${escapeHtml(percentage)}% off</div><div style="margin:8px 0;font-family:monospace;font-size:21px;line-height:28px;font-weight:700;letter-spacing:.4px;color:#064e3b;word-break:break-word;">${escapeHtml(code)}</div><div style="font-size:13px;line-height:19px;color:#47665c;">Use before ${escapeHtml(expiry)}</div></div><p style="margin:18px 0 0;font-size:13px;line-height:20px;color:#64748b;">This is a genuine single-use code from ${escapeHtml(brand)}, linked to your customer account. Keep it private and enter it at checkout.</p>${shopLink}</td></tr><tr><td style="padding:14px 24px;border-top:1px solid #e5ece9;background:#fafcfb;font-size:12px;line-height:18px;color:#6b7280;">Sent by ${escapeHtml(brand)}${storeDomain ? ` &middot; ${escapeHtml(storeDomain)}` : ""}</td></tr></table></td></tr></table></body></html>`;
  const text = `Hi ${greeting},\n\nThanks for ${displayOrder || "your recent order"} at ${brand}.\n\nYour ${percentage}% off code: ${code}\nUse before: ${expiry}\n\nThis genuine, single-use code is linked to your customer account. Keep it private and enter it at checkout.${safeUrl ? `\n\nShop: ${safeUrl}` : ""}`;
  return { storeName: brand, percentage, html, text };
}

function getDevelopmentTestRecipient() {
  const recipient = process.env.REWARD_EMAIL_TEST_RECIPIENT?.trim();
  if (process.env.NODE_ENV === "production" || !validEmail(recipient)) return null;
  return recipient;
}

function validStoreUrl(value) {
  try {
    const url = new URL(String(value || ""));
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch { return null; }
}
function validEmail(value) { return typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value); }
function uniqueEmailAddresses(values) { const addresses = new Map(); for (const value of values) { if (!validEmail(value)) continue; const email = value.trim(); const key = email.toLowerCase(); if (!addresses.has(key)) addresses.set(key, email); } return [...addresses.values()]; }
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character]); }
