import {ProductDiscountSelectionStrategy} from '../generated/api';

export function isFreeGiftConfig(value) {
  try { const config = JSON.parse(value); return Boolean(config?.giftVariantId) && ['order_value', 'order_quantity', 'bxgy'].includes(config?.trigger); } catch { return false; }
}

export function runFreeGiftDiscount(input, value) {
  const config = parse(value);
  if (!config.giftVariantId) return {operations: []};
  const giftLines = input.cart.lines.filter((line) => line.merchandise?.id === config.giftVariantId);
  if (!giftLines.length || !qualifies(input, config)) return {operations: []};
  let remaining = config.giftQuantity;
  const targets = giftLines.flatMap((line) => {
    const quantity = Math.min(remaining, Number(line.quantity || 0));
    remaining -= quantity;
    return quantity > 0 ? [{cartLine: {id: line.id, quantity}}] : [];
  });
  if (!targets.length) return {operations: []};
  return {operations: [{productDiscountsAdd: {candidates: [{message: config.message, targets, value: {percentage: {value: '100.00'}}}], selectionStrategy: ProductDiscountSelectionStrategy.First}}]};
}

function qualifies(input, config) {
  const eligible = input.cart.lines.filter((line) => {
    if (line.merchandise?.id === config.giftVariantId) return false;
    const product = line.merchandise?.product;
    if (!product) return false;
    if (config.productMode === 'products') return config.selectedProductIds.includes(product.id);
    if (config.productMode === 'collections') return product.inSelectedCollections === true;
    return true;
  });
  if (config.trigger === 'order_value') {
    const value = eligible.reduce((total, line) => total + Number(line.cost?.amountPerQuantity?.amount || 0) * Number(line.quantity || 0), 0);
    return value >= config.minimumOrderValue;
  }
  return eligible.reduce((total, line) => total + Number(line.quantity || 0), 0) >= config.minimumQuantity;
}

function parse(value) {
  try {
    const raw = JSON.parse(value);
    return {
      trigger: ['order_quantity', 'bxgy'].includes(raw?.trigger) ? raw.trigger : 'order_value',
      minimumOrderValue: positive(raw?.minimumOrderValue, 0),
      minimumQuantity: positiveInteger(raw?.minimumQuantity, 1),
      productMode: ['collections', 'products'].includes(raw?.productMode) ? raw.productMode : 'all',
      selectedProductIds: ids(raw?.selectedProductIds),
      giftVariantId: String(raw?.giftVariantId || ''),
      giftQuantity: positiveInteger(raw?.giftQuantity, 1),
      message: typeof raw?.message === 'string' && raw.message.trim() ? raw.message.trim() : 'Free gift applied',
    };
  } catch { return {}; }
}
function ids(value) { return Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []; }
function positive(value, fallback) { const number = Number(value); return Number.isFinite(number) && number >= 0 ? number : fallback; }
function positiveInteger(value, fallback) { const number = Number(value); return Number.isInteger(number) && number > 0 ? number : fallback; }
