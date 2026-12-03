# Post-purchase rewards

```text
Customer pays for an eligible order
        |
        v
Shopify orders/create or orders/updated webhook
        |
        v
App verifies HMAC and upserts one queue job per shop + campaign + order
        |
        v
Secured worker loads the order using that shop's offline access token
        |
        +-- not paid / no customer / not targeted --> mark skipped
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
- Require a paid order before a reward is issued.
- Decide whether redeeming a reward starts the same cycle again.

Every generated Shopify code is limited to the customer from the qualifying order, can be used once, and is recorded with its shop. Code generation uses a cryptographically random suffix. Before recovering an interrupted job, the app verifies its app-owned discount tag; it never adopts an existing merchant or another-app code.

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

   The queue makes webhook retries, repeated deliveries, and multiple workers safe. Do not expose this route without the bearer secret.

3. Deploy the Shopify configuration after server deployment so `orders/create` and `orders/updated` remain registered:

   ```powershell
   npm run deploy
   ```

## Public Shopify App Store requirements

This feature needs `read_orders` (already declared) and `write_discounts` (already declared). It also reads a customer's email from an order solely to deliver a transactional reward. For a public app, request **Protected customer data** and the **Email** field in the Shopify Dev Dashboard, document the purpose and retention policy, and complete Shopify's required review before enabling this on production stores. Shopify redacts unapproved protected fields, so the worker safely skips an order with no available email.

The app owner configures the verified transactional sender once in Railway; merchants never enter Gmail or SMTP credentials. Every reward message contains the customer-only code, its percentage, and expiration date. The Shopify store contact email is included in CC when it is available. The app does not store customer email; its reward records retain only the minimum Shopify customer ID necessary to bind and report on the discount. The existing `customers/redact` and `shop/redact` handlers remove reward-linked customer data and all shop data, respectively.

References: [Shopify protected customer data](https://shopify.dev/docs/apps/launch/protected-customer-data), [DiscountCodeBasicCreate](https://shopify.dev/docs/api/admin-graphql/2026-07/mutations/discountCodeBasicCreate), and [access scopes](https://shopify.dev/docs/apps/build/authentication-authorization/manage-access-scopes).
