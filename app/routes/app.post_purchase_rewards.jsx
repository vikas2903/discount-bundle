import { useEffect, useMemo, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { getRewardCampaign, listRewardActivity, saveRewardCampaign } from "../services/post-purchase-rewards.server";
import { getMerchantEmailSettings, saveMerchantEmailSettings } from "../services/merchant-email-settings.server.js";
import { DEFAULT_REWARD_CAMPAIGN, normalizeRewardCampaign, validateRewardCampaign } from "../utils/reward-campaign";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const [activity, emailSettings] = await Promise.all([
    listRewardActivity(session.shop), getMerchantEmailSettings(session.shop),
  ]);
  return {
    campaign: activity.campaign?.config || (await getRewardCampaign(session.shop))?.config || DEFAULT_REWARD_CAMPAIGN,
    rewards: activity.rewards,
    jobs: activity.jobs,
    emailSettings,
    loadError: null,
  };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  const form = await request.formData();
  const config = normalizeRewardCampaign(JSON.parse(String(form.get("config") || "{}")));
  const emailConfig = JSON.parse(String(form.get("emailConfig") || "{}"));
  const errors = validateRewardCampaign(config);
  if (errors.length) return { ok: false, errors, config };
  try {
    await saveRewardCampaign(session.shop, config);
    const savedEmailSettings = await saveMerchantEmailSettings(session.shop, emailConfig);
    return { ok: true, config, emailSettings: savedEmailSettings };
  } catch (error) {
    return { ok: false, errors: [error instanceof Error ? error.message : String(error)], config };
  }
};

export default function PostPurchaseRewardsPage() {
  const { campaign, rewards, jobs, emailSettings, loadError } = useLoaderData();
  const fetcher = useFetcher();
  const shopify = useAppBridge();
  const [form, setForm] = useState(() => normalizeRewardCampaign(campaign));
  const [email, setEmail] = useState(() => ({ enabled: Boolean(emailSettings?.enabled), smtpHost: emailSettings?.smtpHost || "", smtpPort: emailSettings?.smtpPort || 587, smtpSecure: Boolean(emailSettings?.smtpSecure), smtpUsername: emailSettings?.smtpUsername || "", smtpPassword: "", fromName: emailSettings?.fromName || "", fromEmail: emailSettings?.fromEmail || "", replyTo: emailSettings?.replyTo || "" }));
  const [savedEmailSettings, setSavedEmailSettings] = useState(emailSettings);
  const [selectedTargetLabels, setSelectedTargetLabels] = useState([]);
  const errors = fetcher.data?.errors || [];
  useEffect(() => { if (fetcher.data?.ok) { setSavedEmailSettings(fetcher.data.emailSettings); shopify.toast.show("Post-purchase rewards saved"); } }, [fetcher.data, shopify]);
  const selectedIds = form.targetMode === "collections" ? form.targetCollectionIds : form.targetProductIds;
  const setSelectedIds = (ids) => setForm((current) => current.targetMode === "collections" ? { ...current, targetCollectionIds: ids } : { ...current, targetProductIds: ids });
  const openTargetPicker = async () => {
    const type = form.targetMode === "collections" ? "collection" : "product";
    const selected = await shopify.resourcePicker({
      type, action: "select", multiple: true,
      selectionIds: selectedIds.map((id) => ({ id })),
      filter: type === "product" ? { draft: false, archived: false } : undefined,
    });
    if (!selected) return;
    setSelectedIds(selected.map((item) => item.id));
    setSelectedTargetLabels(selected.map((item) => item.title || item.handle || item.id));
  };
  const summary = useMemo(() => `${rewards.filter((reward) => reward.status === "ISSUED").length} issued · ${rewards.filter((reward) => reward.status === "REDEEMED").length} redeemed`, [rewards]);
  const deliveryReady = Boolean(savedEmailSettings?.enabled && savedEmailSettings?.hasPassword);
  const targetSummary = form.targetMode === "all" ? "All products" : `${selectedIds.length} ${form.targetMode}`;

  return <s-page heading="Post-purchase rewards">
    <div style={wrap}>
      <div style={hero}><div><span style={eyebrow}>Retention automation</span><h1 style={title}>Turn each purchase into the next one</h1><p style={copy}>After a qualifying paid order, the app creates a one-use customer-bound Shopify code and emails it. {summary}</p></div><span style={form.enabled ? livePill : pausePill}>{form.enabled ? "Live" : "Paused"}</span></div>
      <section style={dashboardPanel}><div style={dashboardHead}><div><span style={eyebrowDark}>Saved configuration</span><h2 style={dashboardTitle}>Reward automation status</h2></div><span style={deliveryReady ? connectedPill : needsSetupPill}>{deliveryReady ? "Email connected" : "Email setup needed"}</span></div><div style={dashboardGrid}>
        <DashboardCard label="Automation" value={form.enabled ? "Live" : "Paused"} detail={form.enabled ? "Eligible paid orders are watched" : "Turn this on to start rewards"} success={form.enabled} />
        <DashboardCard label="Reward" value={`${form.discountPercentage}% off`} detail={`Valid for ${form.validForDays} days`} />
        <DashboardCard label="Applies to" value={targetSummary} detail={form.targetMode === "all" ? "No catalog restriction" : "Chosen in Shopify picker"} />
        <DashboardCard label="Email delivery" value={deliveryReady ? "Ready" : "Not ready"} detail={deliveryReady ? `From ${savedEmailSettings.fromEmail}` : "Save a merchant SMTP mailbox"} success={deliveryReady} />
      </div><p style={dashboardHelp}>{rewards.length ? "Rewards and redemptions are shown below." : "No reward has been issued yet. Place a paid test order after saving, then run the reward worker."}</p></section>
      {loadError ? <s-banner tone="critical"><s-paragraph>{loadError}</s-paragraph></s-banner> : null}
      {errors.length ? <s-banner tone="critical"><s-paragraph>{errors.join(" ")}</s-paragraph></s-banner> : null}
      <fetcher.Form method="post" onSubmit={(event) => { const input = event.currentTarget.querySelector('input[name="config"]'); const emailInput = event.currentTarget.querySelector('input[name="emailConfig"]'); if (input) input.value = JSON.stringify(form); if (emailInput) emailInput.value = JSON.stringify(email); }}>
        <input type="hidden" name="config" />
        <input type="hidden" name="emailConfig" />
        <section style={panel}><h2 style={heading}>Reward rules</h2><div style={grid}>
          <label style={field}><span>Enable rewards</span><input type="checkbox" checked={form.enabled} onChange={(event) => setForm({ ...form, enabled: event.target.checked })} /></label>
          <label style={field}><span>Discount percentage</span><input type="number" min="1" max="100" step="0.01" value={form.discountPercentage} onChange={(event) => setForm({ ...form, discountPercentage: event.target.value })} /></label>
          <label style={field}><span>Code prefix</span><input value={form.codePrefix} maxLength="12" onChange={(event) => setForm({ ...form, codePrefix: event.target.value })} /><small>Unique suffixes are added automatically.</small></label>
          <label style={field}><span>Code valid for (days)</span><input type="number" min="1" max="365" value={form.validForDays} onChange={(event) => setForm({ ...form, validForDays: event.target.value })} /></label>
          <label style={field}><span>Generate only after paid orders</span><input type="checkbox" checked={form.requirePaidOrder} onChange={(event) => setForm({ ...form, requirePaidOrder: event.target.checked })} /></label>
          <label style={field}><span>Reward again when this code is redeemed</span><input type="checkbox" checked={form.repeatAfterRewardRedemption} onChange={(event) => setForm({ ...form, repeatAfterRewardRedemption: event.target.checked })} /></label>
        </div></section>
        <section style={panel}><h2 style={heading}>Where the next-purchase discount applies</h2><div style={radioRow}>{[["all", "All products"], ["products", "Specific products"], ["collections", "Specific collections"]].map(([mode, label]) => <label key={mode} style={radio}><input type="radio" checked={form.targetMode === mode} onChange={() => { setForm({ ...form, targetMode: mode }); setSelectedTargetLabels([]); }} /> {label}</label>)}</div>
          {form.targetMode !== "all" ? <div style={targetPicker}><div><strong>Select {form.targetMode}</strong><p style={muted}>Search your Shopify catalog and choose one or more {form.targetMode}.</p></div><button type="button" style={pickerButton} onClick={openTargetPicker}>{selectedIds.length ? `Edit ${selectedIds.length} selected` : `Choose ${form.targetMode}`}</button>{selectedIds.length ? <div style={selectedTargets}>{(selectedTargetLabels.length ? selectedTargetLabels : selectedIds).slice(0, 5).map((label) => <span key={label} style={targetPill}>{label}</span>)}{selectedIds.length > 5 ? <span style={targetPill}>+{selectedIds.length - 5} more</span> : null}</div> : null}</div> : null}
        </section>
        <section style={panel}><h2 style={heading}>Merchant email (SMTP)</h2><div style={grid}>
          <label style={field}><span>Use this merchant mailbox</span><input type="checkbox" checked={email.enabled} onChange={(event) => setEmail({ ...email, enabled: event.target.checked })} /></label>
          <label style={field}><span>SMTP host</span><input value={email.smtpHost} placeholder="smtp.example.com" onChange={(event) => setEmail({ ...email, smtpHost: event.target.value })} /></label>
          <label style={field}><span>Port</span><input type="number" value={email.smtpPort} onChange={(event) => setEmail({ ...email, smtpPort: event.target.value })} /></label>
          <label style={field}><span>Secure SMTP (port 465)</span><input type="checkbox" checked={email.smtpSecure} onChange={(event) => setEmail({ ...email, smtpSecure: event.target.checked })} /></label>
          <label style={field}><span>SMTP username</span><input value={email.smtpUsername} onChange={(event) => setEmail({ ...email, smtpUsername: event.target.value })} /></label>
          <label style={field}><span>SMTP password / app password</span><input type="password" value={email.smtpPassword} placeholder={savedEmailSettings?.hasPassword ? "Saved — leave blank to keep" : "Required"} onChange={(event) => setEmail({ ...email, smtpPassword: event.target.value })} /></label>
          <label style={field}><span>Sender email</span><input type="email" value={email.fromEmail} onChange={(event) => setEmail({ ...email, fromEmail: event.target.value })} /></label>
          <label style={field}><span>Sender name</span><input value={email.fromName} onChange={(event) => setEmail({ ...email, fromName: event.target.value })} /></label>
          <label style={field}><span>Reply-to email (optional)</span><input type="email" value={email.replyTo} onChange={(event) => setEmail({ ...email, replyTo: event.target.value })} /></label>
        </div></section>
        <div style={notice}><strong>Security:</strong> the SMTP password is encrypted before storage and is never displayed again. Customer email is used only as the recipient and is not saved.</div>
        <button type="submit" style={primary} disabled={fetcher.state !== "idle"}>{fetcher.state === "idle" ? "Save reward automation" : "Saving…"}</button>
      </fetcher.Form>
      <section style={panel}><h2 style={heading}>Recent rewards</h2>{rewards.length ? <div style={tableWrap}><table style={table}><thead><tr><th>Code</th><th>Status</th><th>Email</th><th>Created</th></tr></thead><tbody>{rewards.map((reward) => <tr key={reward.id}><td><code>{reward.discountCode}</code></td><td>{reward.status}</td><td>{reward.emailStatus}</td><td>{new Date(reward.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div> : <div style={emptyState}><strong>No rewards have been created yet</strong><span>Save the setup, complete a paid test order, then trigger the reward worker. The issued code will appear here.</span></div>}</section>
      {jobs.some((job) => ["FAILED", "WAITING_FOR_EMAIL_CONFIGURATION"].includes(job.status)) ? <s-banner tone="warning"><s-paragraph>Some queued rewards need attention. Configure email delivery, then trigger the secure worker route again. Latest reason: {jobs.find((job) => job.lastError)?.lastError || "See recent jobs."}</s-paragraph></s-banner> : null}
    </div>
  </s-page>;
}

function DashboardCard({ label, value, detail, success = false }) { return <div style={dashboardCard}><span style={dashboardLabel}>{label}</span><strong style={{ ...dashboardValue, color: success ? "#047857" : "#0f172a" }}>{value}</strong><small style={dashboardDetail}>{detail}</small></div>; }

const wrap = { maxWidth: "72rem", margin: "0 auto", display: "grid", gap: "1rem", paddingBottom: "2rem" };
const dashboardPanel = { background: "#fff", border: "1px solid #dbe4f0", borderRadius: "14px", padding: "1.25rem", boxShadow: "0 1px 2px rgba(15,23,42,.04)" };
const dashboardHead = { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: "1rem", flexWrap: "wrap", marginBottom: "1rem" };
const eyebrowDark = { color: "#0f766e", fontWeight: 800, fontSize: ".7rem", letterSpacing: ".08em", textTransform: "uppercase" };
const dashboardTitle = { margin: ".25rem 0 0", color: "#0f172a", fontSize: "1.2rem" };
const dashboardGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(12rem,1fr))", gap: ".75rem" };
const dashboardCard = { display: "grid", gap: ".3rem", minHeight: "5.75rem", padding: ".9rem", border: "1px solid #e2e8f0", borderRadius: "10px", background: "#f8fafc" };
const dashboardLabel = { color: "#64748b", fontSize: ".78rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em" };
const dashboardValue = { fontSize: "1rem" }; const dashboardDetail = { color: "#64748b", fontSize: ".78rem", lineHeight: 1.35 };
const connectedPill = { padding: ".35rem .65rem", borderRadius: "999px", background: "#dcfce7", color: "#166534", fontWeight: 700, fontSize: ".82rem" };
const needsSetupPill = { ...connectedPill, background: "#fef3c7", color: "#92400e" }; const dashboardHelp = { margin: "1rem 0 0", color: "#475569", fontSize: ".88rem" };
const emptyState = { display: "grid", gap: ".4rem", padding: "1rem", border: "1px dashed #cbd5e1", borderRadius: "8px", color: "#64748b", lineHeight: 1.5 };
const hero = { display: "flex", justifyContent: "space-between", alignItems: "start", gap: "1rem", padding: "1.6rem", color: "#fff", borderRadius: "16px", background: "linear-gradient(125deg,#172554,#0f766e)", flexWrap: "wrap" };
const eyebrow = { color: "#a7f3d0", textTransform: "uppercase", fontWeight: 700, fontSize: ".72rem", letterSpacing: ".08em" };
const title = { fontSize: "1.8rem", margin: ".35rem 0" }; const copy = { margin: 0, color: "#64748b", lineHeight: 1.5 }; const livePill = { padding: ".3rem .65rem", borderRadius: "999px", background: "#dcfce7", color: "#166534", fontWeight: 700 }; const pausePill = { ...livePill, background: "#e2e8f0", color: "#475569" };
const panel = { background: "#fff", border: "1px solid #e2e8f0", borderRadius: "12px", padding: "1.25rem", marginBottom: "1rem" }; const heading = { margin: "0 0 1rem", color: "#0f172a", fontSize: "1.05rem" }; const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(15rem,1fr))", gap: "1rem" }; const field = { display: "grid", gap: ".4rem", color: "#334155", fontWeight: 600, fontSize: ".9rem" }; const radioRow = { display: "flex", flexWrap: "wrap", gap: "1rem" }; const radio = { color: "#334155" }; const targetPicker = { display: "grid", gap: ".75rem", marginTop: "1rem", padding: "1rem", border: "1px solid #dbe4f0", borderRadius: "10px", background: "#f8fafc" }; const pickerButton = { width: "fit-content", border: "1px solid #0f766e", borderRadius: "8px", padding: ".65rem .85rem", background: "#f0fdfa", color: "#115e59", fontWeight: 700, cursor: "pointer" }; const selectedTargets = { display: "flex", flexWrap: "wrap", gap: ".4rem" }; const targetPill = { padding: ".3rem .55rem", borderRadius: "999px", background: "#e2e8f0", color: "#334155", fontSize: ".8rem" }; const muted = { margin: ".3rem 0 0", color: "#64748b", fontSize: ".9rem" }; const primary = { border: 0, borderRadius: "8px", padding: ".72rem 1rem", background: "#0f766e", color: "#fff", fontWeight: 700, cursor: "pointer" }; const notice = { padding: ".9rem", margin: "0 0 1rem", borderRadius: "8px", background: "#eff6ff", color: "#1e3a5f", fontSize: ".9rem" }; const tableWrap = { overflowX: "auto" }; const table = { width: "100%", borderCollapse: "collapse", textAlign: "left" };
