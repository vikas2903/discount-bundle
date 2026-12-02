import {
  DEFAULT_FREE_GIFT_FUNCTION_HANDLE,
  formatFreeGiftDiscountInput,
  FREE_GIFT_METAFIELD_KEY,
  FREE_GIFT_METAFIELD_NAMESPACE,
  parseFreeGiftConfig,
} from "../utils/free-gift";

export async function listFreeGiftDiscounts(admin) {
  const response = await admin.graphql(
    `#graphql
      query FreeGiftDiscounts {
        discountNodes(first: 100, query: "type:app", sortKey: UPDATED_AT, reverse: true) {
          edges { node {
            id
            metafield(namespace: "${FREE_GIFT_METAFIELD_NAMESPACE}", key: "${FREE_GIFT_METAFIELD_KEY}") { value }
            discount { ... on DiscountAutomaticApp { discountId title status startsAt endsAt } }
          } }
        }
      }`,
  );
  const json = await response.json();
  return {
    discounts: (json.data?.discountNodes?.edges || []).map(({ node }) => {
      if (!node.metafield?.value || !node.discount?.discountId) return null;
      return { nodeId: node.id, discountId: node.discount.discountId, title: node.discount.title, status: node.discount.status, startsAt: node.discount.startsAt, endsAt: node.discount.endsAt, config: parseFreeGiftConfig(node.metafield.value) };
    }).filter(Boolean),
    graphqlErrors: json.errors || [],
  };
}

export async function createFreeGiftDiscount(admin, { title, startsAt, endsAt, config }) {
  const response = await admin.graphql(
    `#graphql
      mutation CreateFreeGift($discount: DiscountAutomaticAppInput!) {
        discountAutomaticAppCreate(automaticAppDiscount: $discount) {
          automaticAppDiscount { discountId title status startsAt endsAt }
          userErrors { field message }
        }
      }`,
    { variables: { discount: formatFreeGiftDiscountInput({ title, startsAt, endsAt, functionHandle: resolveFreeGiftFunctionHandle(), config }) } },
  );
  return parseMutation(await response.json(), "discountAutomaticAppCreate");
}

export async function updateFreeGiftDiscount(admin, { id, title, startsAt, endsAt, config }) {
  const response = await admin.graphql(
    `#graphql
      mutation UpdateFreeGift($id: ID!, $discount: DiscountAutomaticAppInput!) {
        discountAutomaticAppUpdate(id: $id, automaticAppDiscount: $discount) {
          automaticAppDiscount { discountId title status startsAt endsAt }
          userErrors { field message }
        }
      }`,
    { variables: { id, discount: formatFreeGiftDiscountInput({ title, startsAt, endsAt, functionHandle: resolveFreeGiftFunctionHandle(), config }) } },
  );
  return parseMutation(await response.json(), "discountAutomaticAppUpdate");
}

export async function toggleFreeGiftStatus(admin, { id, nextStatus }) {
  const operation = nextStatus === "disable" ? "discountAutomaticDeactivate" : "discountAutomaticActivate";
  const response = await admin.graphql(
    `#graphql
      mutation ToggleFreeGift($id: ID!) {
        ${operation}(id: $id) {
          automaticDiscountNode { automaticDiscount { ... on DiscountAutomaticApp { discountId title status startsAt endsAt } } }
          userErrors { field message }
        }
      }`, { variables: { id } },
  );
  const json = await response.json();
  const payload = json.data?.[operation];
  return { ok: !payload?.userErrors?.length && Boolean(payload?.automaticDiscountNode?.automaticDiscount), discount: payload?.automaticDiscountNode?.automaticDiscount || null, userErrors: payload?.userErrors || [], graphqlErrors: json.errors || [] };
}

export async function deleteFreeGiftDiscount(admin, id) {
  const response = await admin.graphql(
    `#graphql
      mutation DeleteFreeGift($id: ID!) { discountAutomaticDelete(id: $id) { deletedAutomaticDiscountId userErrors { field message } } }`,
    { variables: { id } },
  );
  const json = await response.json(); const payload = json.data?.discountAutomaticDelete;
  return { ok: !payload?.userErrors?.length && Boolean(payload?.deletedAutomaticDiscountId), deletedAutomaticDiscountId: payload?.deletedAutomaticDiscountId || null, userErrors: payload?.userErrors || [], graphqlErrors: json.errors || [] };
}

export function resolveFreeGiftFunctionHandle() { return process.env.SHOPIFY_BUNDLE_FUNCTION_HANDLE || DEFAULT_FREE_GIFT_FUNCTION_HANDLE; }

function parseMutation(json, field) {
  const payload = json.data?.[field];
  return { ok: !payload?.userErrors?.length && Boolean(payload?.automaticAppDiscount), discount: payload?.automaticAppDiscount || null, userErrors: payload?.userErrors || [], graphqlErrors: json.errors || [] };
}
