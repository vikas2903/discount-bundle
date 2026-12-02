import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { rewardCollections } from "./reward-mongo.server.js";

export async function getMerchantEmailSettings(shop) {
  const { emailSettings } = await rewardCollections();
  return publicSettings(await emailSettings.findOne({ shop }));
}

export async function saveMerchantEmailSettings(shop, input) {
  const { emailSettings, jobs } = await rewardCollections(); const current = await emailSettings.findOne({ shop });
  const config = normalise(input, current);
  if (config.enabled && !config.smtpPasswordCiphertext) throw new Error("Enter an SMTP password or app password before enabling customer email.");
  await emailSettings.updateOne({ shop }, { $set: { ...config, updatedAt: new Date() }, $setOnInsert: { shop, createdAt: new Date() } }, { upsert: true });
  if (config.enabled) await jobs.updateMany({ shop, status: "WAITING_FOR_EMAIL_CONFIGURATION" }, { $set: { status: "RETRY", nextAttemptAt: new Date(), lastError: null, updatedAt: new Date() } });
  return publicSettings({ shop, ...config });
}

export async function getMerchantEmailTransportSettings(shop) {
  const { emailSettings } = await rewardCollections(); const settings = await emailSettings.findOne({ shop });
  return settings?.enabled ? { ...settings, smtpPassword: decrypt(settings.smtpPasswordCiphertext) } : null;
}

function normalise(input, current) {
  const port = Number(input.smtpPort); const password = String(input.smtpPassword || "");
  const config = { enabled: Boolean(input.enabled), smtpHost: String(input.smtpHost || "").trim(), smtpPort: Number.isInteger(port) && port > 0 && port < 65536 ? port : 587, smtpSecure: Boolean(input.smtpSecure), smtpUsername: String(input.smtpUsername || "").trim(), smtpPasswordCiphertext: password ? encrypt(password) : current?.smtpPasswordCiphertext || "", fromName: optional(input.fromName), fromEmail: String(input.fromEmail || "").trim(), replyTo: optional(input.replyTo) };
  if (config.enabled && (!config.smtpHost || !config.smtpUsername || !config.fromEmail)) throw new Error("SMTP host, username, and sender email are required before enabling customer email.");
  if (config.smtpSecure && config.smtpPort !== 465) throw new Error("Use secure SMTP only with port 465. Use port 587 with secure SMTP turned off.");
  return config;
}
function publicSettings(settings) { if (!settings) return null; const safe = { ...settings }; const hasPassword = Boolean(safe.smtpPasswordCiphertext); delete safe._id; delete safe.smtpPasswordCiphertext; return { ...safe, hasPassword }; }
function key() { const result = Buffer.from(String(process.env.EMAIL_SETTINGS_ENCRYPTION_KEY || ""), "base64"); if (result.length !== 32) throw new Error("EMAIL_SETTINGS_ENCRYPTION_KEY must be a base64-encoded 32-byte key."); return result; }
function encrypt(value) { const iv = randomBytes(12); const cipher = createCipheriv("aes-256-gcm", key(), iv); const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]); return `v1:${iv.toString("base64")}:${cipher.getAuthTag().toString("base64")}:${encrypted.toString("base64")}`; }
function decrypt(value) { const [version, iv, tag, encrypted] = String(value || "").split(":"); if (version !== "v1" || !iv || !tag || !encrypted) throw new Error("Stored SMTP credential is invalid."); const cipher = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64")); cipher.setAuthTag(Buffer.from(tag, "base64")); return Buffer.concat([cipher.update(Buffer.from(encrypted, "base64")), cipher.final()]).toString("utf8"); }
function optional(value) { const text = String(value || "").trim(); return text || null; }
