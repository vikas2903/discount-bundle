(() => {
  const endpoint = window.DiscountBundleFreeGift?.endpoint;
  if (!endpoint || window.__discountBundleFreeGiftLoaded) return;
  window.__discountBundleFreeGiftLoaded = true;
  let pending = false;

  const run = async () => {
    if (pending) return;
    pending = true;
    try {
      const cartResponse = await fetch(`${window.Shopify?.routes?.root || "/"}cart.js`, { credentials: "same-origin" });
      if (!cartResponse.ok) return;
      const cart = await cartResponse.json();
      const response = await fetch(endpoint, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ items: cart.items.map(({ product_id, variant_id, quantity, original_line_price, final_line_price }) => ({ product_id, variant_id, quantity, original_line_price, final_line_price })) }) });
      if (!response.ok) return;
      const { gifts = [] } = await response.json();
      const eligibleGiftIds = new Set(gifts.map((gift) => String(gift.id)));
      const removals = Object.fromEntries(cart.items.filter((item) => item.properties?._discount_bundle_free_gift && !eligibleGiftIds.has(String(item.properties._discount_bundle_free_gift))).map((item) => [item.key, 0]));
      if (Object.keys(removals).length) {
        await fetch(`${window.Shopify?.routes?.root || "/"}cart/update.js`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ updates: removals }) });
        document.dispatchEvent(new CustomEvent("cart:updated"));
        return;
      }
      const additions = gifts.filter((gift) => gift.variantId && !cart.items.some((item) => String(item.variant_id) === String(gift.variantId))).map((gift) => ({ id: gift.variantId, quantity: Math.max(1, Number(gift.quantity) || 1), properties: { _discount_bundle_free_gift: gift.id } }));
      // The cart itself is the source of truth: once its gift variant is
      // present there are no additions. Do not cache a cart signature here,
      // otherwise removing a gift and adding it back without changing another
      // line would permanently prevent the helper from restoring the gift.
      if (!additions.length) return;
      const addResponse = await fetch(`${window.Shopify?.routes?.root || "/"}cart/add.js`, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ items: additions }) });
      if (!addResponse.ok) return;
      const message = gifts[0]?.message || "Your free gift has been added.";
      show(message);
      document.dispatchEvent(new CustomEvent("cart:updated"));
      document.dispatchEvent(new CustomEvent("discount-bundle:free-gift-added"));
    } catch (_) { /* A cart helper must never interrupt checkout. */ } finally { pending = false; }
  };
  const schedule = () => window.setTimeout(run, 250);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", schedule, { once: true }); else schedule();
  document.addEventListener("cart:updated", schedule);
  document.addEventListener("change", (event) => { if (event.target.closest("form[action*='/cart']")) schedule(); });
  document.addEventListener("submit", (event) => { if (event.target.matches("form[action*='/cart/add'], form[action*='/cart/change']")) window.setTimeout(schedule, 650); });
  function show(message) {
    const existing = document.querySelector("[data-discount-bundle-gift-toast]");
    if (existing) existing.remove();
    const toast = document.createElement("div"); toast.dataset.discountBundleGiftToast = ""; toast.setAttribute("role", "status"); toast.textContent = `🎁 ${message}`;
    Object.assign(toast.style, { position: "fixed", right: "18px", bottom: "18px", zIndex: "2147483647", maxWidth: "300px", padding: "12px 14px", borderRadius: "10px", background: "#0f766e", color: "#fff", font: "600 14px/1.4 system-ui,sans-serif", boxShadow: "0 10px 30px rgba(15,23,42,.22)" });
    document.body.append(toast); window.setTimeout(() => toast.remove(), 4500);
  }
})();
