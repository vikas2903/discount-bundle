export const FREE_GIFT_METAFIELD_NAMESPACE = "$app:free-gift";
export const FREE_GIFT_METAFIELD_KEY = "function-configuration";
export const DEFAULT_FREE_GIFT_FUNCTION_HANDLE = "bundle-pack-3-for-999";

export const DEFAULT_FREE_GIFT_CONFIG = {
  title: "",
  status: "DRAFT",
  trigger: "order_value",
  minimumOrderValue: 0,
  minimumQuantity: 1,
  productMode: "all",
  selectedCollectionIds: [],
  selectedProductIds: [],
  giftProductId: "",
  giftVariantId: "",
  giftQuantity: 1,
  message: "Free gift added to your order",
  combinations: { productDiscounts: false, orderDiscounts: false, shippingDiscounts: false },
};

export function parseFreeGiftConfig(value) {
  try {
    return normalizeFreeGiftConfig(JSON.parse(value || "{}"));
  } catch {
    return { ...DEFAULT_FREE_GIFT_CONFIG, selectedCollectionIds: [], selectedProductIds: [] };
  }
}

export function normalizeFreeGiftConfig(config) {
  const productMode = ["all", "collections", "products"].includes(config?.productMode)
    ? config.productMode
    : "all";
  return {
    title: String(config?.title || "").trim() || "Free gift offer",
    status: config?.status === "ACTIVE" ? "ACTIVE" : "DRAFT",
    // Older drafts used `bxgy` for the same quantity-based rule. Keep them
    // compatible while presenting one unambiguous Buy X, Get Y choice.
    trigger: config?.trigger === "order_quantity" || config?.trigger === "bxgy" ? "order_quantity" : "order_value",
    minimumOrderValue: decimal(config?.minimumOrderValue, 0),
    minimumQuantity: integer(config?.minimumQuantity, 1),
    productMode,
    selectedCollectionIds: ids(config?.selectedCollectionIds),
    selectedProductIds: ids(config?.selectedProductIds),
    giftProductId: String(config?.giftProductId || "").trim(),
    giftVariantId: String(config?.giftVariantId || "").trim(),
    giftQuantity: integer(config?.giftQuantity, 1),
    message: String(config?.message || "").trim() || DEFAULT_FREE_GIFT_CONFIG.message,
    combinations: {
      productDiscounts: Boolean(config?.combinations?.productDiscounts),
      orderDiscounts: Boolean(config?.combinations?.orderDiscounts),
      shippingDiscounts: Boolean(config?.combinations?.shippingDiscounts),
    },
  };
}

export function validateFreeGiftConfig(config) {
  const errors = [];
  if (!String(config?.title || "").trim()) errors.push("Offer name is required.");
  if (!config?.giftProductId || !config?.giftVariantId) errors.push("Choose the product variant to give away.");
  if (config?.productMode === "collections" && !config.selectedCollectionIds?.length) errors.push("Choose at least one qualifying collection.");
  if (config?.productMode === "products" && !config.selectedProductIds?.length) errors.push("Choose at least one qualifying product.");
  if (config?.trigger === "order_value" && Number(config.minimumOrderValue) <= 0) errors.push("Enter an order value greater than zero.");
  if ((config?.trigger === "order_quantity" || config?.trigger === "bxgy") && Number(config.minimumQuantity) < 1) errors.push("Enter a qualifying quantity of at least one.");
  if (Number(config?.giftQuantity) < 1) errors.push("Gift quantity must be at least one.");
  return errors;
}

export function formatFreeGiftDiscountInput({ title, startsAt, endsAt, functionHandle, config }) {
  return {
    title: String(title || config.title || "").trim() || "Free gift offer",
    startsAt: startsAt || new Date().toISOString(),
    endsAt: endsAt || null,
    functionHandle: functionHandle || DEFAULT_FREE_GIFT_FUNCTION_HANDLE,
    discountClasses: ["PRODUCT"],
    combinesWith: config.combinations,
    metafields: [{
      namespace: FREE_GIFT_METAFIELD_NAMESPACE,
      key: FREE_GIFT_METAFIELD_KEY,
      type: "json",
      value: JSON.stringify(config),
    }, {
      // The shared Function's input query receives collection IDs through this
      // existing variable source. This small mirror is only query input; the
      // complete free-gift rule remains in the free-gift metafield above.
      namespace: "$app:bundle-discount",
      key: "function-configuration",
      type: "json",
      value: JSON.stringify({ selectedCollectionIds: config.selectedCollectionIds }),
    }],
  };
}

function ids(value) {
  return Array.isArray(value) ? [...new Set(value.map((item) => String(item || "").trim()).filter(Boolean))] : [];
}
function integer(value, fallback) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
}
function decimal(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : fallback;
}
