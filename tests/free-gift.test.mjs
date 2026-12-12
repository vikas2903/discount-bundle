import test from "node:test";
import assert from "node:assert/strict";
import {
  formatFreeGiftDiscountInput,
  normalizeFreeGiftConfig,
  validateFreeGiftConfig,
} from "../app/utils/free-gift.js";

test("free-gift settings keep only valid qualifying targets", () => {
  const config = normalizeFreeGiftConfig({
    title: "  Gift with purchase  ",
    trigger: "order_quantity",
    minimumQuantity: "2",
    productMode: "products",
    selectedProductIds: ["gid://shopify/Product/1", "gid://shopify/Product/1", ""],
    giftProductId: "gid://shopify/Product/2",
    giftVariantId: "gid://shopify/ProductVariant/2",
    giftQuantity: "1",
  });

  assert.equal(config.title, "Gift with purchase");
  assert.equal(config.minimumQuantity, 2);
  assert.deepEqual(config.selectedProductIds, ["gid://shopify/Product/1"]);
  assert.deepEqual(validateFreeGiftConfig(config), []);
});

test("free-gift discount input supplies the collection query variable and product class", () => {
  const config = normalizeFreeGiftConfig({
    title: "Collection gift",
    trigger: "order_value",
    minimumOrderValue: 50,
    productMode: "collections",
    selectedCollectionIds: ["gid://shopify/Collection/1"],
    giftProductId: "gid://shopify/Product/2",
    giftVariantId: "gid://shopify/ProductVariant/2",
  });
  const input = formatFreeGiftDiscountInput({
    title: config.title,
    startsAt: "2026-12-12T00:00:00.000Z",
    endsAt: null,
    config,
  });

  assert.deepEqual(input.discountClasses, ["PRODUCT"]);
  assert.equal(input.metafields.length, 2);
  assert.deepEqual(JSON.parse(input.metafields[1].value), {
    selectedCollectionIds: ["gid://shopify/Collection/1"],
  });
});
