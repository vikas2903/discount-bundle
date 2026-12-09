import test from "node:test";
import assert from "node:assert/strict";
import { buildRewardEmailRecipients } from "../app/services/reward-email.server.js";

test("reward email includes distinct checkout and customer email addresses", () => {
  assert.deepEqual(
    buildRewardEmailRecipients({
      orderEmail: "checkout@example.com",
      customerEmail: "account@example.com",
      storeEmail: "store@example.com",
    }),
    {
      to: ["checkout@example.com", "account@example.com"],
      cc: ["store@example.com"],
    },
  );
});

test("reward email deduplicates matching customer, checkout, and store addresses", () => {
  assert.deepEqual(
    buildRewardEmailRecipients({
      orderEmail: "Customer@example.com",
      customerEmail: "customer@example.com",
      storeEmail: "CUSTOMER@example.com",
    }),
    {
      to: ["Customer@example.com"],
      cc: [],
    },
  );
});

test("reward email uses valid addresses available on the order", () => {
  assert.deepEqual(
    buildRewardEmailRecipients({
      orderEmail: "not-an-email",
      customerEmail: "account@example.com",
      storeEmail: null,
    }),
    {
      to: ["account@example.com"],
      cc: [],
    },
  );
});
