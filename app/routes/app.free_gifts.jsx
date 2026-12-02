import { useEffect, useState } from "react";
import { useFetcher, useLoaderData, useNavigate, useOutlet } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { authenticate } from "../shopify.server";
import { getVolumeCollections, getVolumeProducts } from "../services/volume-discount.server";
import { deleteFreeGiftDiscount, listFreeGiftDiscounts, toggleFreeGiftStatus } from "../services/free-gift.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const [collections, products, gifts] = await Promise.all([getVolumeCollections(admin), getVolumeProducts(admin), listFreeGiftDiscounts(admin)]);
  return { collections: collections.collections, products: products.products, gifts: gifts.discounts, errors: [...collections.graphqlErrors, ...products.graphqlErrors, ...gifts.graphqlErrors].map((error) => error.message).filter(Boolean) };
};

export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request); const data = await request.formData(); const id = String(data.get("discountId") || ""); const intent = String(data.get("intent") || "");
  if (!id) return { ok: false, error: "The free-gift offer could not be found." };
  const result = intent === "delete" ? await deleteFreeGiftDiscount(admin, id) : ["enable", "disable"].includes(String(data.get("nextStatus"))) ? await toggleFreeGiftStatus(admin, { id, nextStatus: String(data.get("nextStatus")) }) : null;
  if (!result) return { ok: false, error: "Unsupported free-gift action." };
  return { ...result, action: intent };
};

export default function FreeGiftsPage() {
  const outlet = useOutlet();
  if (outlet) return outlet;
  return <FreeGiftsListPage />;
}

function FreeGiftsListPage() {
  const { gifts, errors } = useLoaderData(); const navigate = useNavigate(); const fetcher = useFetcher(); const shopify = useAppBridge(); const [filter, setFilter] = useState("all");
  useEffect(() => { if (fetcher.data?.ok) shopify.toast.show(fetcher.data.action === "delete" ? "Free gift deleted" : "Free gift updated"); }, [fetcher.data, shopify]);
  const visible = gifts.filter((gift) => filter === "all" || (filter === "active" ? gift.status === "ACTIVE" : gift.status !== "ACTIVE"));
  return <s-page heading="Free gifts"><div style={wrap}>
    <div style={hero}><div><span style={eyebrow}>Rewards engine</span><h1 style={heroTitle}>Free gifts that feel intentional</h1><p style={heroCopy}>Create a separate reward for each collection, product group, cart value, or Buy X Get Y campaign.</p></div><button onClick={() => navigate("/app/free_gifts/new")} style={primary}>Create free gift</button></div>
    <div style={steps}>{[["1", "Set the trigger", " Use cart value, order quantity, or Buy X Get Y."], ["2", " Choose a gift", " Select exactly which product variant becomes free."], ["3", "Activate", " The cart helper adds a qualifying gift once per order."]].map(([n, title, detail]) => <div key={n} style={step}><b>{n}</b><span><strong>{title}</strong><small>{detail}</small></span></div>)}</div>
    {errors.length ? <s-banner tone="critical"><s-paragraph>{errors.join(" | ")}</s-paragraph></s-banner> : null}{fetcher.data?.error ? <s-banner tone="critical"><s-paragraph>{fetcher.data.error}</s-paragraph></s-banner> : null}
    <div style={panel}><div style={tabs}>{[["all", `All (${gifts.length})`], ["active", `Active (${gifts.filter((gift) => gift.status === "ACTIVE").length})`], ["inactive", `Inactive (${gifts.filter((gift) => gift.status !== "ACTIVE").length})`]].map(([key, label]) => <button key={key} onClick={() => setFilter(key)} style={{ ...tab, ...(filter === key ? activeTab : {}) }}>{label}</button>)}</div>
      {visible.length ? <div style={grid}>{visible.map((gift) => <article key={gift.discountId} style={giftCard}><div style={{ display: "flex", justifyContent: "space-between", gap: ".75rem" }}><div><span style={gift.status === "ACTIVE" ? activePill : pill}>{gift.status === "ACTIVE" ? "Live" : "Inactive"}</span><h2 style={cardTitle}>{gift.title}</h2><p style={copy}>{describe(gift.config)}</p></div><span style={giftIcon}>Gift</span></div><div style={details}><span>Gift: <strong>{gift.config.giftQuantity} item{gift.config.giftQuantity > 1 ? "s" : ""}</strong></span><span>{gift.config.productMode === "all" ? "All products qualify" : `${gift.config.selectedCollectionIds?.length || gift.config.selectedProductIds?.length || 0} targeted`}</span></div><div style={{ display: "flex", gap: ".55rem", flexWrap: "wrap" }}><button style={button} onClick={() => navigate(`edit/${encodeURIComponent(gift.discountId)}`)}>Edit</button><fetcher.Form method="post"><input name="intent" value="toggle" type="hidden" /><input name="discountId" value={gift.discountId} type="hidden" /><input name="nextStatus" value={gift.status === "ACTIVE" ? "disable" : "enable"} type="hidden" /><button type="submit" style={button}>{gift.status === "ACTIVE" ? "Deactivate" : "Activate"}</button></fetcher.Form><fetcher.Form method="post" onSubmit={(event) => { if (!window.confirm(`Delete ${gift.title}?`)) event.preventDefault(); }}><input name="intent" value="delete" type="hidden" /><input name="discountId" value={gift.discountId} type="hidden" /><button type="submit" style={danger}>Delete</button></fetcher.Form></div></article>)}</div> : <div style={empty}><span style={giftIcon}>Gift</span><strong>No free gifts here yet</strong><p>Create a reward and make the first checkout feel memorable.</p></div>}</div>
  </div></s-page>;
}
function describe(config) { if (config.trigger === "order_value") return `Free gift on orders over ${config.minimumOrderValue}.`; return `Buy ${config.minimumQuantity} qualifying item${config.minimumQuantity === 1 ? "" : "s"} to unlock this gift.`; }
const wrap = { width: "100%", maxWidth: "72rem", margin: "0 auto", display: "grid", gap: "1.25rem", padding: "0 .25rem 2.5rem", boxSizing: "border-box" };
const hero = { padding: "1.75rem", borderRadius: "16px", color: "#fff", background: "linear-gradient(125deg,#0f172a,#115e59)", display: "flex", justifyContent: "space-between", gap: "1.5rem", alignItems: "center", flexWrap: "wrap" };
const eyebrow = { color: "#99f6e4", textTransform: "uppercase", fontWeight: 750, fontSize: ".7rem", letterSpacing: ".1em" };
const heroTitle = { margin: ".35rem 0 .5rem", fontSize: "clamp(1.65rem,3vw,2.1rem)", lineHeight: 1.15, letterSpacing: "-.035em" };
const heroCopy = { margin: 0, color: "#d1fae5", lineHeight: 1.55, maxWidth: "39rem", fontSize: ".95rem" };
const copy = { margin: 0, color: "#64748b", lineHeight: 1.55, fontSize: ".9rem" };
const primary = { background: "#fff", color: "#115e59", border: 0, borderRadius: "8px", padding: ".72rem 1rem", fontWeight: 700, fontSize: ".9rem", cursor: "pointer" };
const steps = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(16rem,1fr))", gap: ".75rem" };
const step = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "12px", padding: "1rem", display: "flex", alignItems: "flex-start", gap: ".75rem", color: "#334155" };
const panel = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "14px", overflow: "hidden", boxShadow: "0 1px 2px rgba(15,23,42,.035)" };
const tabs = { padding: ".7rem .85rem", borderBottom: "1px solid #e5e7eb", display: "flex", gap: ".35rem" };
const tab = { border: 0, background: "transparent", padding: ".5rem .7rem", borderRadius: "7px", cursor: "pointer", fontWeight: 650, color: "#64748b", fontSize: ".88rem" };
const activeTab = { background: "#ecfdf5", color: "#047857" };
const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(18rem,1fr))", gap: ".9rem", padding: "1rem" };
const giftCard = { border: "1px solid #e5e7eb", borderRadius: "11px", padding: "1.1rem", display: "grid", gap: ".9rem", background: "#fff" };
const cardTitle = { fontSize: "1rem", lineHeight: 1.35, color: "#0f172a", margin: ".65rem 0 .25rem", letterSpacing: "-.01em" };
const giftIcon = { display: "inline-flex", alignItems: "center", justifyContent: "center", height: "1.8rem", padding: "0 .5rem", borderRadius: "999px", background: "#f0fdfa", color: "#0f766e", fontSize: ".72rem", fontWeight: 750, letterSpacing: ".03em", textTransform: "uppercase" };
const pill = { fontSize: ".7rem", padding: ".22rem .5rem", borderRadius: "999px", background: "#f1f5f9", color: "#64748b", fontWeight: 700 };
const activePill = { ...pill, background: "#dcfce7", color: "#166534" };
const details = { display: "grid", gap: ".35rem", padding: ".75rem", background: "#f8fafc", borderRadius: "8px", color: "#475569", fontSize: ".86rem", lineHeight: 1.45 };
const button = { border: "1px solid #d1d5db", background: "#fff", padding: ".48rem .68rem", borderRadius: "7px", cursor: "pointer", fontWeight: 650, color: "#334155", fontSize: ".84rem" };
const danger = { ...button, color: "#b91c1c", borderColor: "#fecaca" };
const empty = { padding: "4rem 1rem", display: "grid", justifyItems: "center", gap: ".65rem", color: "#64748b", fontSize: ".92rem" };
