/* eslint-disable react/prop-types */
import { useMemo, useState } from "react";
import { useAppBridge } from "@shopify/app-bridge-react";
import { localDateTimeToIso } from "../../utils/date-time";

export default function FreeGiftForm({ fetcher, form, setForm, products, isEditing, discountId, schedule, onCancel }) {
  const shopify = useAppBridge();
  const [dates, setDates] = useState([toDateInput(schedule?.startsAt) || nowInput(), toDateInput(schedule?.endsAt)]);
  const [pickedGift, setPickedGift] = useState(null);
  const [selectedTargetLabels, setSelectedTargetLabels] = useState([]);
  const productMode = form.productMode || "all";
  const savedGift = useMemo(() => products.flatMap((product) => (product.variants || []).map((variant) => ({ ...variant, product }))).find((variant) => variant.id === form.giftVariantId), [products, form.giftVariantId]);
  const chosenGift = pickedGift || savedGift;
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const openGiftPicker = async () => {
    const selectionIds = form.giftProductId && form.giftVariantId
      ? [{ id: form.giftProductId, variants: [{ id: form.giftVariantId }] }]
      : [];
    const selected = await shopify.resourcePicker({
      type: "product",
      action: "select",
      multiple: false,
      selectionIds,
      filter: { variants: true, draft: false, archived: false },
    });
    const product = Array.isArray(selected) ? selected[0] : selected?.selection?.[0];
    const variant = product?.variants?.[0];
    if (!product || !variant) {
      if (selected) shopify.toast.show("Select one product variant to use as the free gift.", { isError: true });
      return;
    }
    setPickedGift({ id: variant.id, title: variant.title || "Default Title", product: { id: product.id, title: product.title || "Selected product" } });
    setForm((current) => ({ ...current, giftProductId: product.id, giftVariantId: variant.id }));
  };
  const openTargetPicker = async (type) => {
    const isCollection = type === "collection";
    const field = isCollection ? "selectedCollectionIds" : "selectedProductIds";
    const selected = await shopify.resourcePicker({
      type,
      action: (form[field] || []).length ? "select" : "add",
      multiple: true,
      selectionIds: (form[field] || []).map((id) => ({ id })),
    });
    if (!selected) return;
    set(field, selected.map((item) => item.id));
    setSelectedTargetLabels(selected.map((item) => item.title || item.handle || item.id));
  };
  const targetIds = productMode === "collections" ? form.selectedCollectionIds || [] : form.selectedProductIds || [];

  return <fetcher.Form method="post" style={formShell}>
    <input type="hidden" name="intent" value={isEditing ? "update" : "create"} />
    <input type="hidden" name="discountId" value={discountId || ""} />
    <input type="hidden" name="startsAt" value={localDateTimeToIso(dates[0])} />
    <input type="hidden" name="endsAt" value={localDateTimeToIso(dates[1])} />
    <input type="hidden" name="config" value={JSON.stringify(form)} />
    <div style={stack}>
      <div style={introCard}>
        <span style={eyebrow}>Automatic reward</span>
        <h2 style={introTitle}>Set up a free gift</h2>
        <p style={introCopy}>When a shopper qualifies, the selected gift is added to the cart and discounted at checkout.</p>
      </div>
      <section style={card}><h3 style={heading}>1. Gift details</h3>
        <label style={label}>Offer name<input required value={form.title} onChange={(event) => set("title", event.target.value)} style={input} placeholder="Free skincare pouch" /></label>
        <label style={label}>Discount message<input value={form.message} onChange={(event) => set("message", event.target.value)} style={input} placeholder="Your free gift is applied" /></label>
        <div style={label}><span>Free product variant</span><button type="button" onClick={openGiftPicker} style={pickerButton}>{chosenGift ? "Change product variant" : "Select product variant"}</button></div>
        {chosenGift ? <p style={selectedNote}>Gift selected: <strong>{chosenGift.product.title}</strong>{chosenGift.title && chosenGift.title !== "Default Title" ? ` — ${chosenGift.title}` : ""}</p> : <p style={muted}>Choose the exact variant Shopify should add and discount for free.</p>}
        <label style={{ ...label, maxWidth: "12rem" }}>Gift quantity<input type="number" min="1" value={form.giftQuantity} onChange={(event) => set("giftQuantity", Number(event.target.value))} style={input} /></label>
      </section>
      <section style={card}><h3 style={heading}>2. Qualification rule</h3>
        <div style={choices}>{[
          ["order_value", "Cart value", " Give the gift after a minimum cart subtotal."],
          ["order_quantity", "Cart quantity", " Give the gift after X qualifying items are in the cart."],
        ].map(([value, name, detail]) => <label key={value} style={{ ...choice, ...(form.trigger === value ? selectedChoice : {}) }}><input type="radio" aria-label={name} checked={form.trigger === value} onChange={() => set("trigger", value)} /><span><strong>{name}</strong><small>{detail}</small></span></label>)}</div>
        {form.trigger === "order_value" ? <label style={{ ...label, maxWidth: "15rem" }}>Minimum order value<input type="number" min="0.01" step="0.01" value={form.minimumOrderValue} onChange={(event) => set("minimumOrderValue", Number(event.target.value))} style={input} /></label> : <label style={{ ...label, maxWidth: "15rem" }}>Required quantity<input type="number" min="1" value={form.minimumQuantity} onChange={(event) => set("minimumQuantity", Number(event.target.value))} style={input} /></label>}
      </section>
      <section style={card}><h3 style={heading}>3. Which items qualify?</h3>
        <div style={choices}>{[["all", "All products"], ["collections", "Selected collections"], ["products", " Selected products"]].map(([value, name]) => <label key={value} style={{ ...choice, ...(productMode === value ? selectedChoice : {}) }}><input type="radio" aria-label={name} checked={productMode === value} onChange={() => { set("productMode", value); setSelectedTargetLabels([]); }} /><span><strong>{name}</strong><small>{value === "all" ? " Any paid product can unlock the gift." : ` Only chosen ${value} count.`}</small></span></label>)}</div>
        {productMode !== "all" ? <div style={targetPicker}><div><strong>{productMode === "collections" ? "Collections" : "Products"}</strong><p style={muted}>Use Shopify’s picker to choose the items that can unlock this gift.</p></div><button type="button" onClick={() => openTargetPicker(productMode === "collections" ? "collection" : "product")} style={pickerButton}>{targetIds.length ? `Edit ${targetIds.length} selected` : `Choose ${productMode}`}</button>{targetIds.length ? <div style={selectedTargets}>{(selectedTargetLabels.length ? selectedTargetLabels : targetIds).slice(0, 4).map((label) => <span key={label} style={targetPill}>{label}</span>)}{targetIds.length > 4 ? <span style={targetPill}>+{targetIds.length - 4} more</span> : null}</div> : null}</div> : null}
      </section>
      <section style={card}><h3 style={heading}>4. Schedule and save</h3><div style={dateGrid}><label style={label}>Start<input type="datetime-local" value={dates[0] || ""} onChange={(event) => setDates([event.target.value, dates[1]])} style={input} required /></label><label style={label}>End (optional)<input type="datetime-local" min={dates[0] || undefined} value={dates[1] || ""} onChange={(event) => setDates([dates[0], event.target.value])} style={input} /></label></div><p style={muted}>{isEditing ? "Save changes to update the live discount configuration." : "New offers are active at the start time. You can deactivate an offer from the Free gifts list."}</p><div style={{ display: "flex", gap: ".7rem", flexWrap: "wrap" }}><button type="submit" disabled={fetcher.state !== "idle"} style={primary}>{fetcher.state === "idle" ? (isEditing ? "Save free gift" : "Create free gift") : "Saving…"}</button><button type="button" onClick={onCancel} style={secondary}>Cancel</button></div></section>
    </div>
  </fetcher.Form>;
}
const nowInput = () => { const date = new Date(); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 16); };
const toDateInput = (value) => { if (!value) return ""; const date = new Date(value); date.setMinutes(date.getMinutes() - date.getTimezoneOffset()); return date.toISOString().slice(0, 16); };
const formShell = { width: "100%" };
const stack = { display: "grid", gap: "1.25rem", maxWidth: "48rem", margin: "0 auto", padding: "0 0 2.5rem" };
const card = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: "14px", padding: "1.5rem", display: "grid", gap: "1rem", boxShadow: "0 1px 2px rgba(15,23,42,.035)" };
const introCard = { ...card, padding: "1.6rem", gap: ".55rem", background: "linear-gradient(135deg,#134e4a,#0f766e)", color: "#fff", border: 0 };
const eyebrow = { fontSize: ".7rem", fontWeight: 750, letterSpacing: ".1em", textTransform: "uppercase", color: "#ccfbf1" };
const introTitle = { margin: 0, fontSize: "1.65rem", lineHeight: 1.2, letterSpacing: "-.025em" };
const introCopy = { margin: 0, color: "#d1fae5", maxWidth: "39rem", lineHeight: 1.55, fontSize: ".94rem" };
const muted = { margin: 0, color: "#64748b", lineHeight: 1.55, fontSize: ".92rem" };
const heading = { margin: 0, fontSize: "1rem", lineHeight: 1.35, color: "#0f172a", letterSpacing: "-.01em" };
const label = { display: "grid", gap: ".4rem", fontWeight: 650, color: "#334155", fontSize: ".9rem" };
const input = { width: "100%", boxSizing: "border-box", border: "1px solid #d1d5db", borderRadius: "8px", padding: ".68rem .75rem", font: "inherit", fontSize: ".94rem", color: "#0f172a", background: "#fff" };
const choices = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(12.5rem,1fr))", gap: ".65rem" };
const choice = { display: "flex", alignItems: "flex-start", gap: ".65rem", border: "1px solid #e2e8f0", borderRadius: "10px", padding: ".85rem", cursor: "pointer", color: "#334155", background: "#fff" };
const selectedChoice = { borderColor: "#0f766e", background: "#f0fdfa", boxShadow: "0 0 0 1px rgba(15,118,110,.12)" };
const targetPicker = { display: "grid", gap: ".75rem", border: "1px solid #e2e8f0", borderRadius: "10px", padding: "1rem", background: "#f8fafc" };
const selectedNote = { margin: 0, padding: ".7rem .8rem", color: "#115e59", background: "#f0fdfa", border: "1px solid #ccfbf1", borderRadius: "8px", fontSize: ".9rem" };
const pickerButton = { width: "fit-content", border: "1px solid #0f766e", borderRadius: "8px", padding: ".68rem .85rem", background: "#f0fdfa", color: "#115e59", font: "inherit", fontSize: ".9rem", fontWeight: 700, cursor: "pointer" };
const selectedTargets = { display: "flex", gap: ".4rem", flexWrap: "wrap" };
const targetPill = { maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", padding: ".32rem .55rem", borderRadius: "999px", background: "#e2e8f0", color: "#334155", fontSize: ".8rem" };
const dateGrid = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(15rem,1fr))", gap: "1rem" };
const primary = { border: 0, borderRadius: "8px", padding: ".72rem 1rem", background: "#0f766e", color: "#fff", fontWeight: 700, fontSize: ".9rem", cursor: "pointer" };
const secondary = { border: "1px solid #d1d5db", borderRadius: "8px", padding: ".72rem 1rem", background: "#fff", color: "#334155", fontWeight: 650, fontSize: ".9rem", cursor: "pointer" };
