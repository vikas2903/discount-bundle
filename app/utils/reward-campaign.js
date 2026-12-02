const TARGET_MODES = new Set(["all", "products", "collections"]);

export const DEFAULT_REWARD_CAMPAIGN = {
  enabled: false,
  discountPercentage: 10,
  codePrefix: "NEXT",
  validForDays: 30,
  targetMode: "all",
  targetProductIds: [],
  targetCollectionIds: [],
  requirePaidOrder: true,
  repeatAfterRewardRedemption: true,
};

export function normalizeRewardCampaign(input = {}) {
  const targetMode = TARGET_MODES.has(input.targetMode) ? input.targetMode : "all";
  return {
    enabled: Boolean(input.enabled),
    discountPercentage: clampNumber(input.discountPercentage, 0.01, 100, 10),
    codePrefix: normalizePrefix(input.codePrefix),
    validForDays: Math.round(clampNumber(input.validForDays, 1, 365, 30)),
    targetMode,
    targetProductIds: stringIds(input.targetProductIds),
    targetCollectionIds: stringIds(input.targetCollectionIds),
    requirePaidOrder: input.requirePaidOrder !== false,
    repeatAfterRewardRedemption: input.repeatAfterRewardRedemption !== false,
  };
}

export function validateRewardCampaign(config) {
  const errors = [];
  if (config.targetMode === "products" && !config.targetProductIds.length) {
    errors.push("Select at least one product for the reward.");
  }
  if (config.targetMode === "collections" && !config.targetCollectionIds.length) {
    errors.push("Select at least one collection for the reward.");
  }
  return errors;
}

export function serializeRewardCampaign(config) {
  return {
    ...config,
    targetProductIds: JSON.stringify(config.targetProductIds),
    targetCollectionIds: JSON.stringify(config.targetCollectionIds),
  };
}

export function readRewardCampaign(record) {
  if (!record) return null;
  return normalizeRewardCampaign({
    ...record,
    targetProductIds: parseIds(record.targetProductIds),
    targetCollectionIds: parseIds(record.targetCollectionIds),
  });
}

function clampNumber(value, minimum, maximum, fallback) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(Math.max(number, minimum), maximum) : fallback;
}

function normalizePrefix(value) {
  const valueToNormalize = String(value || "NEXT").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  return valueToNormalize || "NEXT";
}

function stringIds(value) {
  const values = Array.isArray(value) ? value : [];
  return [...new Set(values.map((item) => String(item || "").trim()).filter(Boolean))].slice(0, 100);
}

function parseIds(value) {
  try {
    return stringIds(JSON.parse(value || "[]"));
  } catch {
    return [];
  }
}
