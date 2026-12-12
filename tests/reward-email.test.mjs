import test from "node:test";
import assert from "node:assert/strict";
import { buildRewardEmailContent, buildRewardEmailRecipients } from "../app/services/reward-email.server.js";

test("reward email sends only to the checkout email when it is available", () => {
  assert.deepEqual(
    buildRewardEmailRecipients({
      orderEmail: "checkout@example.com",
      customerEmail: "account@example.com",
    }),
    {
      to: ["checkout@example.com"],
    },
  );
});

test("reward email uses the customer account email only as a checkout fallback", () => {
  assert.deepEqual(
    buildRewardEmailRecipients({
      orderEmail: "not-an-email",
      customerEmail: "customer@example.com",
    }),
    {
      to: ["customer@example.com"],
    },
  );
});

test("reward email uses valid addresses available on the order", () => {
  assert.deepEqual(
    buildRewardEmailRecipients({
      orderEmail: "not-an-email",
      customerEmail: "account@example.com",
    }),
    {
      to: ["account@example.com"],
    },
  );
});

test("reward email explains the store and order that earned a code", () => {
  const email = buildRewardEmailContent({
    code: "NEXT20-ABCDE",
    percentage: 20,
    expiresAt: "2027-01-11T00:00:00.000Z",
    storeName: "Demo Store",
    storeUrl: "https://demo-store.example",
    orderName: "#1042",
    customerName: "Avery Customer",
  });

  assert.match(email.html, /Demo Store/);
  assert.match(email.html, /#1042/);
  assert.match(email.html, /Avery Customer/);
  assert.match(email.html, /NEXT20-ABCDE/);
  assert.match(email.text, /demo-store\.example/);
});
