import { authenticate } from "../shopify.server";
import { listFreeGiftDiscounts } from "../services/free-gift.server";

export const action = async ({ request }) => {
  const { admin } = await authenticate.public.appProxy(request);
  if (!admin) return Response.json({ gifts: [] }, { status: 401 });
  let cart;
  try { cart = await request.json(); } catch { return Response.json({ gifts: [] }, { status: 400 }); }
  const items = Array.isArray(cart?.items) ? cart.items.slice(0, 100) : [];
  const { discounts } = await listFreeGiftDiscounts(admin);
  const productIds = [...new Set(items.map((item) => String(item.product_id || "")).filter(Boolean).map((id) => `gid://shopify/Product/${id}`))];
  const collectionsByProduct = await loadProductCollections(admin, productIds);
  const now = Date.now();
  const gifts = discounts.filter((discount) => isLive(discount, now)).filter((discount) => qualifies(discount.config, items, collectionsByProduct)).map((discount) => ({ id: discount.discountId, variantId: discount.config.giftVariantId, quantity: discount.config.giftQuantity, message: discount.config.message }));
  return Response.json({ gifts }, { headers: { "Cache-Control": "no-store" } });
};

async function loadProductCollections(admin, ids) {
  if (!ids.length) return new Map();
  const response = await admin.graphql(`#graphql
    query FreeGiftProductCollections($ids: [ID!]!) {
      nodes(ids: $ids) { ... on Product { id collections(first: 250) { nodes { id } } } }
    }`, { variables: { ids } });
  const json = await response.json();
  return new Map((json.data?.nodes || []).filter(Boolean).map((product) => [product.id, new Set((product.collections?.nodes || []).map((collection) => collection.id))]));
}

function qualifies(config, items, collectionsByProduct) {
  const eligible = items.filter((item) => {
    if (`gid://shopify/ProductVariant/${item.variant_id}` === config.giftVariantId) return false;
    const productId = `gid://shopify/Product/${item.product_id}`;
    if (config.productMode === "products") return config.selectedProductIds.includes(productId);
    if (config.productMode === "collections") return config.selectedCollectionIds.some((id) => collectionsByProduct.get(productId)?.has(id));
    return true;
  });
  if (config.trigger === "order_value") return eligible.reduce((total, item) => total + Number(item.original_line_price || item.final_line_price || 0), 0) >= Number(config.minimumOrderValue || 0) * 100;
  return eligible.reduce((total, item) => total + Number(item.quantity || 0), 0) >= Number(config.minimumQuantity || 1);
}
function isLive(discount, now) { return discount.status === "ACTIVE" && (!discount.startsAt || Date.parse(discount.startsAt) <= now) && (!discount.endsAt || Date.parse(discount.endsAt) > now); }
