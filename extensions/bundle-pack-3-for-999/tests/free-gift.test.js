import { describe, expect, test } from "vitest";
import { runFreeGiftDiscount } from "../src/free_gift";

const input = (lines) => ({ cart: { lines } });
const line = ({ id, variantId, productId, quantity, price, collection = false }) => ({
  id,
  quantity,
  cost: { amountPerQuantity: { amount: String(price) } },
  merchandise: { id: variantId, product: { id: productId, inSelectedCollections: collection } },
});
const config = (changes = {}) => JSON.stringify({
  trigger: "order_value",
  minimumOrderValue: 50,
  productMode: "all",
  giftVariantId: "gid://shopify/ProductVariant/gift",
  giftQuantity: 1,
  message: "A free gift for you",
  ...changes,
});

describe("free gift discount", () => {
  test("makes the configured gift variant free after the cart value qualifies", () => {
    const result = runFreeGiftDiscount(input([
      line({ id: "paid", variantId: "gid://shopify/ProductVariant/paid", productId: "gid://shopify/Product/paid", quantity: 1, price: 60 }),
      line({ id: "gift", variantId: "gid://shopify/ProductVariant/gift", productId: "gid://shopify/Product/gift", quantity: 1, price: 10 }),
    ]), config());
    const candidate = result.operations[0].productDiscountsAdd.candidates[0];
    expect(candidate.targets).toEqual([{ cartLine: { id: "gift", quantity: 1 } }]);
    expect(candidate.value.percentage.value).toBe("100.00");
  });

  test("does not make a gift free when the qualifying cart total is too low", () => {
    const result = runFreeGiftDiscount(input([
      line({ id: "paid", variantId: "gid://shopify/ProductVariant/paid", productId: "gid://shopify/Product/paid", quantity: 1, price: 40 }),
      line({ id: "gift", variantId: "gid://shopify/ProductVariant/gift", productId: "gid://shopify/Product/gift", quantity: 1, price: 99 }),
    ]), config());
    expect(result.operations).toEqual([]);
  });

  test("supports collection-only Buy X Get Y gifts", () => {
    const result = runFreeGiftDiscount(input([
      line({ id: "qualifying", variantId: "gid://shopify/ProductVariant/paid", productId: "gid://shopify/Product/paid", quantity: 2, price: 20, collection: true }),
      line({ id: "gift", variantId: "gid://shopify/ProductVariant/gift", productId: "gid://shopify/Product/gift", quantity: 1, price: 15 }),
    ]), config({ trigger: "bxgy", minimumQuantity: 2, productMode: "collections" }));
    expect(result.operations[0].productDiscountsAdd.candidates[0].targets[0].cartLine.id).toBe("gift");
  });
});
