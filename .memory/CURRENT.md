# js-admin-sdk — Current

- **3.15.0 (2026-11-17, unpublished):** `client.partnerProgram` (`src/partnerProgram.ts`), billing filters, agreed price, auto-renew, charge kind, refund/delete, plan `prices`, tenant `subscription_discount` in search. 8 new tests pass; `fetcher.test.ts` failure is pre-existing on HEAD. Not tagged or published.
- **Tenant discount write (2026-11-05, tag v3.14.7):** `updateTenant` accepts `subscriptionDiscount` and omits it when unset. Invoice rows may include `plan_tier`. Hosted checkout still sends no amount and still allows an `ak_` app-user session. Package version stays 3.14.5 until npm publish.

- **Hosted checkout and subscriptions (2026-11-05, tag v3.14.7):** `beginHostedPayment`, `beginTenantHostedPayment`, `getPaymentTransaction`, `getMyPaymentTransaction`. `ApitoSubscriptionClient` uses `graphql-transport-ws` and the ticket subprotocol. `startWatchList` and `startRefetchOnChange` do not poll. No `waitForPayment`. Package version stays 3.14.5. `.memory` stays out of the public commit until asked.

- **Codegen binary (2026-10-19, uncommitted):** `apito-codegen` runs the SDK's own `@graphql-codegen/cli` with GraphQL 16.11.0. Apps no longer need `@graphql-codegen/*`. No package bump. Ask before commit.

- **License identifier (2026-10-18, uncommitted):** `package.json` `license` is `Apache-2.0`. CHANGELOG says the published npm identifier moves from MIT to Apache-2.0. The LICENSE file was already Apache text. No version bump and no publish. Origin is still GitLab. Leave `.memory` out of the public diff. Ask before `./command.sh save`.

- **Facebook token (2026-10-16, uncommitted):** `LoginUserParams.accessToken` and `authMethod: facebook_access_token` use the canonical `loginUser` query with optional `access_token`, matching Dart and Go. TypeScript passes. No version bump; dist is gitignored. Ask before commit or `./command.sh save`.

- **Codegen artifacts (2026-10-12):** `apito-codegen --artifacts sdk` writes types and the SDK only. `app` remains the default and still writes hooks and UI. No package bump. Ask before commit.

- **Billing interval (2026-09-26):** `billingIntervalMonths` on create and update tenant subscription. Allowed 1, 3, 4, 6, 12. No package bump. Dist gitignored — `pnpm build` before publish. Ask before commit.

- **Project share active (2026-09-23):** `PartnerProjectRate.active`. List and upsert send `active` (default false). No package bump. Dist gitignored — `pnpm build` before publish. Ask before commit.

- **Bearer JWT (2026-09-21):** `authHeaders` sets `X-Use-Cookies: false` for `bearerToken` (same as `apt_`). GitLab `d6f128e`. Dist gitignored — `pnpm build` before app bundle.
- **3.14.2 (2026-09-06):** `allFieldRoles` on Casbin policy builder;
  extra unmapped import/export columns pass through (Suchok variants).
- **3.14.1 tagged 2026-09-02:** `updateTenantSubscription` optional
  `partnerId` + `currentPeriodEnd`. `partner_id` is Console / Udbhabon
  Admin only; catalog reads skip it unless `{ includePartner: true }`.

## Last Updated

2026-09-21
