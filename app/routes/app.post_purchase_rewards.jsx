import { useEffect, useId, useMemo, useState } from "react";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { getRewardCampaign, listRewardActivity, resumeRewardJobsForShop, saveRewardCampaign } from "../services/post-purchase-rewards.server";
import { isAppEmailConfigured } from "../services/reward-email.server.js";
import { DEFAULT_REWARD_CAMPAIGN, normalizeRewardCampaign, validateRewardCampaign } from "../utils/reward-campaign";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  await resumeRewardJobsForShop(session.shop);
  const activity = await listRewardActivity(session.shop);
  return {
    campaign: activity.campaign?.config || (await getRewardCampaign(session.shop))?.config || DEFAULT_REWARD_CAMPAIGN,
    rewards: activity.rewards, jobs: activity.jobs, appEmailConfigured: isAppEmailConfigured(),
  };
};

export const action = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  await resumeRewardJobsForShop(session.shop);
  const config = normalizeRewardCampaign(JSON.parse(String((await request.formData()).get("config") || "{}")));
  const errors = validateRewardCampaign(config);
  if (errors.length) return { ok: false, errors, config };
  try { await saveRewardCampaign(session.shop, config); return { ok: true, config }; }
  catch (error) { return { ok: false, errors: [error instanceof Error ? error.message : String(error)], config }; }
};

export default function PostPurchaseRewardsPage() {
  const { campaign, rewards, jobs, appEmailConfigured } = useLoaderData();
  const fetcher = useFetcher(); const shopify = useAppBridge();
  const [form, setForm] = useState(() => normalizeRewardCampaign(campaign));
  const [labels, setLabels] = useState([]);
  useEffect(() => { if (fetcher.data?.ok) { setForm(normalizeRewardCampaign(fetcher.data.config)); shopify.toast.show("Reward automation saved"); } }, [fetcher.data, shopify]);
  const errors = fetcher.data?.errors || [];
  const selectedIds = form.targetMode === "collections" ? form.targetCollectionIds : form.targetProductIds;
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const issued = useMemo(() => rewards.filter((reward) => reward.status === "ISSUED").length, [rewards]);
  const redeemed = useMemo(() => rewards.filter((reward) => reward.status === "REDEEMED").length, [rewards]);
  const chooseTargets = async () => {
    const type = form.targetMode === "collections" ? "collection" : "product";
    const chosen = await shopify.resourcePicker({ type, action: "select", multiple: true, selectionIds: selectedIds.map((id) => ({ id })), filter: type === "product" ? { draft: false, archived: false } : undefined });
    if (!chosen) return;
    const ids = chosen.map((item) => item.id);
    update(form.targetMode === "collections" ? "targetCollectionIds" : "targetProductIds", ids);
    setLabels(chosen.map((item) => item.title || item.handle || item.id));
  };
  const setMode = (mode) => { update("targetMode", mode); setLabels([]); };
  const targetText = form.targetMode === "all" ? "All products" : `${selectedIds.length} ${form.targetMode}`;
  const ready = appEmailConfigured;

  return <s-page><div style={styles.wrap}>
    <header style={{ ...styles.header, alignItems: "flex-start" }}>
      <div><span style={styles.eyebrow}>Customer retention</span><h1 style={styles.title}>Post-purchase rewards</h1><p style={styles.subtitle}>Send each eligible customer a unique discount for their next purchase.</p></div>
      <div style={{ ...styles.statuses, alignItems: "flex-start" }}><Badge good={form.enabled}>{form.enabled ? "Automation live" : "Automation paused"}</Badge><Badge good={ready}>{ready ? "Email ready" : "Email setup needed"}</Badge></div>
    </header>
    <section style={styles.journey}><strong>How it works</strong><span style={styles.journeyCopy}>A simple, automatic journey after every eligible paid order.</span><div style={styles.steps}>{[["1", "Order placed"], ["2", "Code created"], ["3", "Email delivered"], ["4", "Next purchase rewarded"]].map(([number, text]) => <div key={number} style={styles.step}><b style={styles.number}>{number}</b>{text}</div>)}</div></section>
    <section style={styles.card}><div style={styles.cardHeader}><div><span style={styles.eyebrow}>Automation overview</span><h2 style={styles.heading}>Your current reward setup</h2></div><span style={styles.counter}>{issued} issued · {redeemed} redeemed</span></div><div style={styles.metrics}>
      <Metric label="Status" value={form.enabled ? "Live" : "Paused"} detail={form.enabled ? "Eligible orders are rewarded" : "Enable and save to start"} good={form.enabled}/>
      <Metric label="Offer" value={`${form.discountPercentage}% off`} detail={`Valid for ${form.validForDays} days`}/><Metric label="Eligible items" value={targetText} detail={form.targetMode === "all" ? "Store-wide" : "Chosen in Shopify"}/><Metric label="Email delivery" value={ready ? "Ready" : "Unavailable"} detail={ready ? "Sent by the app" : "App setup is required"} good={ready}/>
    </div></section>
    {errors.length ? <s-banner tone="critical"><s-paragraph>{errors.join(" ")}</s-paragraph></s-banner> : null}
    <fetcher.Form method="post" onSubmit={(event) => { event.currentTarget.elements.config.value = JSON.stringify(form); }}><input type="hidden" name="config" />
      <section style={styles.card}><SectionTitle step="1. Configure the reward" title="Reward rules" text="Choose the offer a customer receives after an eligible order."/><div style={styles.grid}>
        <Toggle checked={form.enabled} onChange={(value) => update("enabled", value)} title="Enable rewards" text="Start sending rewards after eligible orders."/>
        <Field label="Discount percentage" help="Enter 10 for a 10% discount."><input style={styles.input} type="number" min="1" max="100" step="0.01" value={form.discountPercentage} onChange={(e) => update("discountPercentage", e.target.value)}/></Field>
        <Field label="Code prefix" help="A unique suffix is added automatically."><input style={styles.input} maxLength="12" value={form.codePrefix} onChange={(e) => update("codePrefix", e.target.value.toUpperCase())}/></Field>
        <Field label="Code valid for" help="The customer cannot use the code after this time."><div style={styles.inputGroup}><input style={{ ...styles.input, borderRadius: "6px 0 0 6px" }} type="number" min="1" max="365" value={form.validForDays} onChange={(e) => update("validForDays", e.target.value)}/><span style={styles.suffix}>days</span></div></Field>
        <Toggle checked={form.requirePaidOrder} onChange={(value) => update("requirePaidOrder", value)} title="Paid orders only" text="Wait until payment is confirmed."/>
        <Toggle checked={form.repeatAfterRewardRedemption} onChange={(value) => update("repeatAfterRewardRedemption", value)} title="Reward the next purchase" text="Send another code when this code is redeemed."/>
      </div></section>
      <section style={styles.card}><SectionTitle step="2. Choose eligible products" title="Where can customers use this reward?" text="Every code is limited to the customer who earned it and can be used once."/><div style={styles.options}>{[["all", "Entire order (all products)", "Use the code on products anywhere in your store."], ["products", "Specific products", "Choose individual products from Shopify."], ["collections", "Specific collections", "Choose collections from Shopify."]].map(([mode, title, text]) => { const id = `reward-target-${mode}`; return <label key={mode} htmlFor={id} aria-label="Reward eligibility option" style={{ ...styles.option, ...(form.targetMode === mode ? styles.optionSelected : {}) }}><input id={id} type="radio" name="reward-target-mode" checked={form.targetMode === mode} onChange={() => setMode(mode)}/><span><strong>{title}</strong><small>{text}</small></span></label>; })}</div>
      {form.targetMode !== "all" ? <div style={styles.picker}><div><strong>Select {form.targetMode}</strong><p style={styles.help}>Use Shopify’s picker to choose one or more {form.targetMode}.</p></div><button type="button" style={styles.secondary} onClick={chooseTargets}>{selectedIds.length ? `Edit selection (${selectedIds.length})` : `Choose ${form.targetMode}`}</button>{selectedIds.length ? <div style={styles.pills}>{(labels.length ? labels : selectedIds).slice(0, 5).map((label) => <span key={label} style={styles.pill}>{label}</span>)}{selectedIds.length > 5 ? <span style={styles.pill}>+{selectedIds.length - 5} more</span> : null}</div> : <span style={styles.empty}>No {form.targetMode} selected yet.</span>}</div> : null}</section>
      <section style={styles.delivery}><span style={styles.emailIcon}>✉</span><div style={{ flex: 1 }}><h2 style={styles.heading}>Email delivery is handled by the app</h2><p style={styles.help}>The app emails the customer their personal code and discount details. Your store contact email receives a copy. No email credentials are needed on this page.</p></div><Badge good={ready}>{ready ? "Ready" : "Unavailable"}</Badge></section>
      <div style={styles.save}><span>Save your changes to update this automation.</span><button type="submit" style={styles.primary} disabled={fetcher.state !== "idle"}>{fetcher.state === "idle" ? "Save changes" : "Saving…"}</button></div>
    </fetcher.Form>
    <section style={styles.card}><div style={styles.cardHeader}><div><span style={styles.eyebrow}>Activity</span><h2 style={styles.heading}>Recent rewards</h2></div><span style={styles.counter}>{issued} issued · {redeemed} redeemed</span></div>{rewards.length ? <div style={styles.tableWrap}><table style={styles.table}><thead><tr><th>Code</th><th>Status</th><th>Email</th><th>Created</th></tr></thead><tbody>{rewards.map((reward) => <tr key={reward.id}><td><code style={styles.code}>{reward.discountCode}</code></td><td><Badge good={reward.status === "REDEEMED"}>{reward.status}</Badge></td><td>{reward.emailStatus}</td><td>{new Date(reward.createdAt).toLocaleString()}</td></tr>)}</tbody></table></div> : <div style={styles.emptyState}><strong>No rewards issued yet</strong><span>When an eligible customer completes a paid order, their reward will appear here.</span></div>}</section>
    {jobs.some((job) => ["FAILED", "WAITING_FOR_APP_EMAIL_CONFIGURATION", "WAITING_FOR_SHOPIFY_SESSION"].includes(job.status)) ? <s-banner tone="warning"><s-paragraph>Some reward emails need attention. Latest reason: {jobs.find((job) => job.lastError)?.lastError || "See recent jobs."}</s-paragraph></s-banner> : null}
  </div></s-page>;
}

function Badge({ good, children }) { return <span style={{ ...styles.badge, display: "inline-flex", alignSelf: "flex-start", alignItems: "center", width: "fit-content", minHeight: "auto", boxSizing: "border-box", lineHeight: 1.2, ...(good ? styles.badgeGood : styles.badgeWarning) }}>{children}</span>; }
function Metric({ label, value, detail, good }) { return <div style={styles.metric}><small>{label}</small><strong style={{ color: good ? "#047857" : "#172554" }}>{value}</strong><span>{detail}</span></div>; }
function SectionTitle({ step, title, text }) { return <div style={styles.sectionTitle}><span style={styles.eyebrow}>{step}</span><h2 style={styles.heading}>{title}</h2><p style={styles.help}>{text}</p></div>; }
function Field({ label, help, children }) { return <label style={styles.field}><span>{label}</span>{children}<small>{help}</small></label>; }
function Toggle({ checked, onChange, title, text }) { const id = useId(); return <label htmlFor={id} aria-label="Reward setting" style={styles.toggle}><input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)}/><span><strong>{title}</strong><small>{text}</small></span></label>; }

const styles = {
  wrap:{maxWidth:"72rem",margin:"0 auto",display:"grid",gap:"1rem",paddingBottom:"2rem"},header:{display:"flex",justifyContent:"space-between",gap:"1rem",flexWrap:"wrap",paddingTop:".5rem"},eyebrow:{display:"block",color:"#008060",fontSize:".72rem",fontWeight:800,letterSpacing:".08em",textTransform:"uppercase"},title:{margin:".25rem 0 0",fontSize:"1.75rem",color:"#172554"},subtitle:{margin:".35rem 0 0",color:"#5c6b7a"},statuses:{display:"flex",gap:".5rem",flexWrap:"wrap"},badge:{display:"inline-block",padding:".32rem .62rem",borderRadius:"999px",fontWeight:700,fontSize:".8rem",whiteSpace:"nowrap"},badgeGood:{background:"#dcfce7",color:"#166534"},badgeWarning:{background:"#fff4ce",color:"#8a6116"},journey:{padding:"1rem 1.1rem",border:"1px solid #c9e6dc",borderRadius:"12px",background:"#f0fdf7",color:"#245141"},journeyCopy:{display:"block",fontSize:".9rem",marginTop:".15rem"},steps:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(12rem,1fr))",gap:".65rem",marginTop:".85rem"},step:{display:"flex",alignItems:"center",gap:".55rem",fontSize:".88rem",fontWeight:650},number:{display:"grid",placeItems:"center",width:"1.5rem",height:"1.5rem",borderRadius:"50%",background:"#008060",color:"white",fontSize:".75rem"},card:{padding:"1.1rem",border:"1px solid #d9e2ea",borderRadius:"12px",background:"#fff"},cardHeader:{display:"flex",justifyContent:"space-between",gap:"1rem",alignItems:"start",marginBottom:"1rem"},heading:{margin:".2rem 0 0",fontSize:"1.08rem",color:"#172554"},counter:{padding:".3rem .55rem",borderRadius:"999px",background:"#f1f5f9",color:"#475569",fontSize:".8rem",whiteSpace:"nowrap"},metrics:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(12rem,1fr))",gap:".75rem"},metric:{display:"grid",gap:".3rem",minHeight:"5.5rem",padding:".85rem",border:"1px solid #e2e8f0",borderRadius:"8px",background:"#fbfcfd",color:"#64748b"},grid:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(15rem,1fr))",gap:".8rem"},sectionTitle:{marginBottom:"1rem"},help:{margin:".3rem 0 0",color:"#64748b",fontSize:".9rem",lineHeight:1.45},field:{display:"grid",gap:".4rem",color:"#334155",fontWeight:650,fontSize:".9rem"},input:{boxSizing:"border-box",width:"100%",minHeight:"2.5rem",border:"1px solid #aebbc8",borderRadius:"6px",padding:".5rem .6rem",font:"inherit"},inputGroup:{display:"flex"},suffix:{display:"grid",placeItems:"center",padding:"0 .7rem",border:"1px solid #aebbc8",borderLeft:0,borderRadius:"0 6px 6px 0",background:"#f8fafc",fontWeight:500,color:"#475569"},toggle:{display:"flex",alignItems:"start",gap:".65rem",padding:".85rem",border:"1px solid #e2e8f0",borderRadius:"8px",cursor:"pointer",color:"#334155"},options:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(13rem,1fr))",gap:".65rem"},option:{display:"flex",gap:".6rem",alignItems:"start",padding:".8rem",border:"1px solid #d7e0e8",borderRadius:"8px",cursor:"pointer",color:"#334155"},optionSelected:{borderColor:"#008060",background:"#f0fdf7",boxShadow:"inset 0 0 0 1px #008060"},picker:{display:"grid",gap:".75rem",marginTop:"1rem",padding:"1rem",border:"1px solid #c9e6dc",borderRadius:"8px",background:"#f7fcfa"},secondary:{width:"fit-content",border:"1px solid #008060",borderRadius:"6px",padding:".6rem .8rem",background:"white",color:"#006e52",fontWeight:700,cursor:"pointer"},pills:{display:"flex",gap:".4rem",flexWrap:"wrap"},pill:{padding:".3rem .55rem",borderRadius:"999px",background:"#e3f4ed",color:"#165b47",fontSize:".8rem"},empty:{color:"#64748b",fontSize:".85rem"},delivery:{display:"flex",alignItems:"start",gap:".8rem",padding:"1rem",border:"1px solid #d8e6ff",borderRadius:"10px",background:"#f6f9ff",flexWrap:"wrap"},emailIcon:{display:"grid",placeItems:"center",width:"2.25rem",height:"2.25rem",borderRadius:"8px",background:"#dbeafe",color:"#1d4ed8"},save:{display:"flex",justifyContent:"space-between",alignItems:"center",gap:"1rem",padding:".85rem 1rem",border:"1px solid #d9e2ea",borderRadius:"10px",background:"white",color:"#64748b",fontSize:".9rem",flexWrap:"wrap"},primary:{border:0,borderRadius:"6px",padding:".68rem 1rem",background:"#008060",color:"white",fontWeight:700,cursor:"pointer"},emptyState:{display:"grid",gap:".4rem",padding:"1rem",border:"1px dashed #cbd5e1",borderRadius:"8px",background:"#fbfcfd",color:"#64748b"},tableWrap:{overflowX:"auto"},table:{width:"100%",borderCollapse:"collapse",textAlign:"left",color:"#334155"},code:{padding:".2rem .35rem",borderRadius:"4px",background:"#f1f5f9",color:"#172554"}
};
