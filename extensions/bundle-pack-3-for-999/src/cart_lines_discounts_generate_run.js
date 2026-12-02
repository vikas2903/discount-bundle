import { DiscountClass } from "../generated/api";
import { isBundleDiscountConfig, runBundleDiscount } from "./bundle_discount";
import { runVolumeDiscount } from "./volume_discount";
import { runFlatOffDiscount } from "./flat_off_discount";
import { isFreeGiftConfig, runFreeGiftDiscount } from "./free_gift";

/**
 * @typedef {import("../generated/api").CartInput} RunInput
 * @typedef {import("../generated/api").CartLinesDiscountsGenerateRunResult} CartLinesDiscountsGenerateRunResult
 */

/**
 * @param {RunInput} input
 * @returns {CartLinesDiscountsGenerateRunResult}
 */
export function cartLinesDiscountsGenerateRun(input) {
  if (!input.cart.lines.length) {
    return { operations: [] };
  }

  const bundleConfigValue = input.discount.bundleConfig?.value;
  const volumeConfigValue = input.discount.volumeConfig?.value;
  const flatOffConfigValue = input.discount.functionConfig?.value;
  const freeGiftConfigValue = input.discount.freeGiftConfig?.value;

  if (bundleConfigValue && isBundleDiscountConfig(bundleConfigValue)) {
    return runBundleDiscount(input, bundleConfigValue);
  }

  if (freeGiftConfigValue && isFreeGiftConfig(freeGiftConfigValue)) {
    return runFreeGiftDiscount(input, freeGiftConfigValue);
  }

  if (input.discount.discountClasses.includes(DiscountClass.Product)) {
    if (flatOffConfigValue) {
      return runFlatOffDiscount(input, flatOffConfigValue);
    }

    if (volumeConfigValue) {
      return runVolumeDiscount(input, volumeConfigValue);
    }

    return { operations: [] };
  }

  return { operations: [] };
}
