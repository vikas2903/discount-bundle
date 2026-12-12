import test from "node:test";
import assert from "node:assert/strict";
import { normalizeRewardCampaign } from "../app/utils/reward-campaign.js";

test("legacy paid-only campaign settings do not delay rewards after order creation", () => {
  const config = normalizeRewardCampaign({ requirePaidOrder: true });

  assert.equal(Object.hasOwn(config, "requirePaidOrder"), false);
});
