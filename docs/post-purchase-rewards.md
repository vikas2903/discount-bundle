# Post-purchase rewards

```text
Eligible prepaid or COD order is created
        |
        v
Shopify orders/create webhook (the only reward trigger)
        |
        v
App verifies HMAC and upserts one queue job per shop + campaign + order
        |
        v
Secured worker loads the order using that shop's offline access token
        |
        +-- no customer / not targeted --> mark skipped
        |
        v
Create a customer-bound, one-use Shopify code (NEXT10-ABC123...)
        |
        v
Send an app-managed transactional email (customer email is not persisted)
        |
        v
Next order webhook marks the matching code redeemed
        |
        +-- repeat enabled --> queue the next reward
```

## Merchant controls

The **Post-purchase rewards** screen stores one configuration for each shop:

- Enable or pause the automation.
- Choose the percentage, code prefix, and expiration period.
- Apply the next-purchase reward to all products, selected products, or selected collections.
- Rewards are issued when an eligible order is created, whether it is prepaid or COD. They do not wait for a payment or order-update webhook.
- Decide whether redeeming a reward starts the same cycle again.

Every generated Shopify code is limited to the customer from the qualifying order, can be used once, and is recorded with its shop. The merchant chooses whether it applies to the entire order (all products), selected products, or selected collections. Each reward is emailed once: the checkout/order email is used first, and the customer account email is used only when no valid checkout email is available. Code generation uses a cryptographically random suffix. Before recovering an interrupted job, the app verifies its app-owned discount tag; it never adopts an existing merchant or another-app code.

## Test in a development store

1. Configure the local app, MongoDB, and SMTP environment values without using production credentials. Set `REWARD_EMAIL_TEST_RECIPIENT` to an inbox you control; this override is honored only outside production and suppresses copies to customer and store addresses.
2. Start the app with `npm run dev`, install it on a development store, and open **Post-purchase rewards**. Enable the campaign, select **Entire order (all products)**, and save.
3. Place a prepaid test order with a customer email. Confirm the test inbox receives the unique code, and verify in Shopify Admin that its discount is limited to that customer, applies to all products, and can be used once.
4. Place a COD test order with a customer email. Confirm it receives the same immediate reward flow; no payment-status update is required.
5. Redeem the code on a second order. With repeat rewards enabled, confirm the second order receives a new reward. With repeat rewards disabled, confirm it does not. Also test a non-eligible product selection and a duplicate `orders/create` delivery; the former should be skipped and the latter must not create duplicate jobs or rewards.

The Post-purchase rewards page shows issued and redeemed codes. For detailed job outcomes, inspect the `reward_jobs` collection for the shop.

## Production setup

1. Set persistent production environment variables:

   ```text
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=<app-email-account>
   SMTP_PASSWORD=<app-email-app-password>
   SMTP_FROM_EMAIL=rewards@your-verified-domain.example
   SMTP_FROM_NAME="Your App Rewards"
   REWARD_JOB_SECRET=<long-random-secret>
   MONGO_DB_URL=mongodb+srv://...
   MONGO_DB_NAME=discount_bundle_rewards
   ```

2. Configure Railway Cron (or another trusted scheduler) to POST every five minutes:

   ```text
   POST https://your-app.example/jobs/reward-email
   Authorization: Bearer <REWARD_JOB_SECRET>
   ```

   The queue makes webhook retries, repeated deliveries, and multiple workers safe. It also retries a temporarily unavailable Shopify offline session every five minutes, so merchants do not need to reopen the app after an order. Do not expose this route without the bearer secret.

   If a Railway service runs `npm run run:reward-worker` as its scheduled task instead, add `REWARD_JOB_SECRET` and either `REWARD_WORKER_URL` or `SHOPIFY_APP_URL` to that service's Railway Variables. The command uses the platform-provided environment and does not require a `.env` file in the container.

3. Deploy the Shopify configuration after server deployment so `orders/create` remains registered. Reward delivery has no dependency on `orders/updated`:

   ```powershell
   npm run deploy
   ```

## Public Shopify App Store requirements

This feature needs `read_orders` (already declared) and `write_discounts` (already declared). It also reads a customer's email from an order solely to deliver a transactional reward. For a public app, request **Protected customer data** and the **Email** field in the Shopify Dev Dashboard, document the purpose and retention policy, and complete Shopify's required review before enabling this on production stores. Shopify redacts unapproved protected fields, so the worker safely skips an order with no available email.

The app owner configures the verified transactional sender once in Railway; merchants never enter Gmail or SMTP credentials. Every reward message contains the customer-only code, its percentage, and expiration date, and is sent only to the qualifying customer's address. The app does not store customer email; its reward records retain only the minimum Shopify customer ID necessary to bind and report on the discount. The existing `customers/redact` and `shop/redact` handlers remove reward-linked customer data and all shop data, respectively.

References: [Shopify protected customer data](https://shopify.dev/docs/apps/launch/protected-customer-data), [DiscountCodeBasicCreate](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/discountCodeBasicCreate), and [access scopes](https://shopify.dev/docs/apps/build/authentication-authorization/manage-access-scopes).
