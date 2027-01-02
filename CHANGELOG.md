# Changelog

## 6.2.1 — 2027-01-02

- **Fix: `ApitoStaffDataClient.getRelationDocuments` returned no child records for has_many relations.** Generated list documents select a relation beside `data`, not inside it, so the lookup that lists child rows matched nothing. Both places are now read.

## 6.2.0 — 2026-12-27

Works with any engine; with open_driver's instant date comparison (engine release after v3.4.0) every stored shape filters correctly.

- **DATE field helpers** (`@apito-io/js-admin-sdk/date`, also exported from the root; no dependencies, safe on Workers), one way to read, write and filter dates in every app, no dependencies (time zones via `Intl`):
  - `parseApitoDate(value, { timeZone })` reads every stored shape — UTC `…Z`, offset `…+06:00`, date-only, zone-less and legacy Go text (`2026-12-27 10:30:00 +0600 +0600`). Date-only and zone-less values are wall-clock times in `timeZone`.
  - `formatApitoDate(value, { timeZone, milliseconds? })` → `2026-12-27T10:30:00+06:00`, the text to store.
  - `apitoDayRange(from, to?, { timeZone })` → inclusive whole-day bounds `[00:00:00, 23:59:59]` in the zone, the same shape apps already send, so older engines read them exactly as before.
  - `apitoInstantRange(start, endExclusive)`, `apitoDateWhere(field, between)`, `apitoDayKey`, `startOfApitoDay(value, { addDays })`, `apitoTimeZoneOffset`.

## 6.1.0 — 2026-12-27

**Needs engine v3.4.0** (subscriptions and invoices are read with the new fields).

- `createTenantSubscription({ subscriptionDiscount })` sets the tenant's monthly discount in the same save. Without `customMonthlyAmount` and `amount`, the first invoice is (plan price − discount) × `billingIntervalMonths`; a custom monthly price wins over the discount. Sent only when set.
- Subscriptions return `price_breakdown` and invoices return `pricing` (`SubscriptionPricing`: plan price, discount, price after discount, custom price, monthly, months, total). The values are kept when a custom price overrides them, so an invoice can show them.

## 6.0.0 — 2026-12-24

**Needs engine v3.0.0.** The partner program moved out of the engine into `hc-partner-plugin` 1.0.0; the engine no longer has partner queries, mutations, arguments or fields.

- **Breaking: removed `client.partnerProgram`** (`PartnerProgramClient` and its types). The same operations are the plugin's REST routes: `client.plugin('/partner').get(...)` / `.post(...)` (for example `/partner/program/config`, `/partner/dashboard`, `/partner/payouts`, `/partner/program/change-requests`).
- **Breaking: removed `searchPartners`, `createPartner`, `updatePartner`, `listPartnerProjectRates`, `upsertPartnerProjectRate`** and the types `ProPartner`, `SearchPartnersResponse`, `PartnerProjectRate`, `CreatePartnerParams`, `UpdatePartnerParams`. Use `/partner/partners/search`, `/partner/partners/create`, `/partner/partners/update`, `/partner/partners/by-email` and `/partner/rates` on the plugin.
- **Breaking: no `partnerId` / `partner_id` anywhere.** Removed from `createTenant`, `updateTenant`, `createTenantSubscription`, `updateTenantSubscription`, `listTenantSubscribers`, `listTenantInvoices`, tenant and subscription results, and the `includePartner` option (`TenantCatalogPartnerOptions` is gone; `getTenants()` takes no options). A tenant's or subscription's partner is the plugin field `pluginFields: { 'hc-partner-plugin': { partner_id } }`; filter with `pluginField: { plugin: 'hc-partner-plugin', key: 'partner_id', value }`. An empty field means Direct.
- **Breaking: removed `priceApprovalId` and `price_approval_id`.** The approval is the plugin field `agreed_price_approval_id`, set by the plugin.
- `invoicePaymentLink({ invoiceId, provider, returnUrl? })` moved from `partnerProgram` to the client root (`InvoicePaymentLink` is in `types`).
- `priceOverrideReason` is unchanged; it now goes to the billing-check plugins, which record it.

## 5.1.0 — 2026-12-23

**Needs an engine with the `pluginStatus` query.**

- `getPluginStatus(pluginId)`: whether a plugin is installed on the engine, running, and activated in the client's project (`PluginStatus`). Needs `plugins.read`. Apps use it to show, per project, whether a plugin works there.
- **Billing purpose on subscriptions** (`SubscriptionBillingPurpose`: `revenue` | `demo` | `comp` | `test`). `createTenantSubscription({ billingPurpose })` now sets the subscription's purpose, not only its first invoice's, and the subscription returns `billing_purpose`. Demo, comp and test bill 0 on every invoice and renewal (marked paid), are not income and earn no partner commission; they refuse a custom price, setup fee, invoice amount or free trial. `admin_adjustment` stays an invoice-only purpose. `listTenantSubscribers({ billingPurpose })` filters by it, and `payingOnly` now leaves demo, comp and test out.
- `priceOverrideReason` on `createTenantSubscription` and `updateTenantSubscription`: a billing admin goes past the partner price rule (below the product minimum, the plan price for a partner customer, or a locked deal's plan or price). The engine records it as an approved request with the reason. The partner price rule applies only in projects where the partner program plugin is activated.

## 5.0.0 — 2026-12-23

**Needs the engine release with plugin fields (after v2.10.0).** Older engines reject the new arguments and fields.

- **Breaking: the agreed price is now the custom price.** `CreateTenantSubscriptionParams.agreedMonthlyAmount` → `customMonthlyAmount`; `ProjectTenantSubscription.agreed_monthly_amount` / `agreed_currency` → `custom_monthly_amount` / `custom_currency`. It is any subscription's monthly price that replaces the plan price, not only a partner deal's. `partnerProgram.checkDeal` keeps its `agreedMonthlyAmount` argument (partner API).
- `updateTenantSubscription`: `customMonthlyAmount`, `customCurrency` (from the next invoice; a locked partner deal still changes only through an approved request).
- **Plugin fields** (values installed plugins keep on records, declared in their manifest `contributions.record_fields`): `pluginFields` on `createTenant`, `updateTenant`, `createTenantSubscription` and `updateTenantSubscription`; `plugin_fields` on tenant and subscription results. A `null` value removes a key; keys left out keep their value. A replacement subscription inherits the replaced one's fields.
- **List filter** `pluginField: { plugin, key, value? }` on `listTenantSubscribers`, `listTenantInvoices` (by the invoice's subscription) and `searchTenants` (in the options). Without `value` it keeps rows that have the field.
- A plugin's billing check may refuse a tenant or subscription change; the call then throws with the plugin's message.
- Types: `PluginFieldValues`, `PluginFieldChanges`, `PluginFieldFilter`, `SearchTenantsOptions`.

## 4.0.1 — 2026-12-23

- `PartnerProgramConfig.lead_lock_days`, `lead_demo_extension_days` and `PartnerTargetConfig.reserved_zone_months` are removed. They were deprecated in 4.0.0, and engine v2.10.0 no longer has them (the lead rules are `hc-partner-plugin` settings, `GET`/`POST /partner/settings`). TypeScript code that still sets them must drop them; the engine ignores them either way.

## 4.0.0 — 2026-12-22

The SDK talks to the engine. Plugins are reached through one generic call, and typed clients for a plugin's routes belong with the app or the plugin, not here.

- **New `client.plugin(prefix, { projectId?, tenantId? })`:** `get(path, query)` and `post(path, body)` on an installed plugin's REST routes, with the client's credentials and project. A system plugin is served at `{origin}/plugin<route>`, a project plugin at `{origin}/plugin/<plugin id><route>`. Failures throw `ApitoError` with the plugin's message and `statusCode` (needs an engine that passes plugin error codes through, 2026-12-22+; older engines answer 500). Types `PluginRestClient`, `PluginQuery`.
- **Breaking: leads and zones left `partnerProgram`.** They moved out of the engine into the `hc-partner-plugin` system plugin, and its engine mutations are gone. `leads`, `registerLead`, `updateLead`, `zones`, `setZone` and `deleteZone` are removed, along with the types `PartnerCustomerLead` and `PartnerZone`. Call the plugin with `client.plugin('/partner')` (routes in its README).
- **New `partnerProgram.assignLeadCustomer({ tenantId, partnerId, leadId, zoneCode })`:** engine `assignPartnerLeadCustomer`. It records that a customer came from a partner's lead; the plugin then converts the lead.
- **Breaking:** `PartnerDashboard` no longer has `active_leads`, `converted_leads` or `zones`. `PartnerProgramConfig.lead_lock_days`, `lead_demo_extension_days` and `targets.reserved_zone_months` are optional and deprecated (now plugin settings).
- Dev: jest 30.5 (jest-runtime 30.4.2 shipped with a jest-mock it could not use).

## 3.16.0 — 2026-12-21

- **Needs engine v2.8.0 or newer.** Subscription results now ask for `trial_ends_at`, `next_invoice_amount`, `next_invoice_currency`, `grace_days`, `effective_grace_days`, `ended_at`, `replaced_by`, `replaces`. Older engines reject those fields.
- `createTenantSubscription`: `trialDays`, `trialEndsAt`, `graceDays`, `autoRenew`, `autoRenewInvoiceStatus`, `replace`. Without `replace`, a tenant that already has a live subscription is refused.
- `updateTenantSubscription`: `graceDays` (`null` resets to the default 3), `trialEndsAt` (trialing only).
- `createTenantInvoice` / `markInvoicePaid`: with engine v2.8.1, paying an invoice for a further period moves a manual subscription's period end by `monthsCovered`.
- New `voidTenantInvoice(invoiceId, note?)` for draft or issued invoices.
- New `getTenantSubscriptionDetail(tenantId, subscriptionId)`: due amount, open invoices, last paid, and linked payment transactions.
- Types: `TenantSubscriptionStatus` (`trialing` / `active` / `past_due` / `canceled` / `expired` / `ended`), `LIVE_SUBSCRIPTION_STATUSES`, `SubscriptionTransaction`.

## 3.15.4 — 2026-12-20

- **Partner dashboard:** `PartnerDashboard` adds `sales` (`PartnerSales`: collected and billed this month and year, dues, last 12 months, per product, recent payments, open invoices; engine v2.7.15+), `rate_percent` / `rate_source`, and `totals.earned_this_month` / `earned_this_year`. `PartnerSummary` adds `rate_percent`, `collected_this_month`, `collected_this_year`, `dues`. All optional, so older engines still type-check.
- `partnerProgram.runCycle()` documents that its reconcile records commission for invoices paid while the program was off.

## 3.15.3 — 2026-12-18

- The HTTP 200 mutation-failure test uses a real `ok: true` response, so publish runs the GraphQL error path.

## 3.15.2 — 2026-12-18

- Sync the lockfile so the public package can publish.

## 3.15.1 — 2026-12-18

- Public examples use generic project ids and hosts. Private notes are no longer part of the published tree.

## 3.15.0 — 2026-11-17

- **Partner Program v4:** `client.partnerProgram` wraps the engine's partner program: config, dashboard and overview, commission ledger, payouts, change requests (price lock), below-minimum approvals (`checkDeal`), customer program state (go-live, welcome call, qualification), leads, zones, target reviews, and `invoicePaymentLink` (hosted EPS link for an issued invoice).
- **Tenant billing:** subscription rows return `auto_renew`, `auto_renew_invoice_status`, `payment_required`, `agreed_monthly_amount`, `agreed_currency`, `price_approval_id`. Invoices return `charge_kind`, `months_covered`, `refunded_at`; lists add `tenant_name`, `plan_tier`, `plan_name`.
- `createTenantSubscription` takes `agreedMonthlyAmount`, `setupAmount`, `priceApprovalId`. `updateTenantSubscription` takes `autoRenew`, `autoRenewInvoiceStatus`. `createTenantInvoice` takes `chargeKind`, `monthsCovered`.
- `listTenantSubscribers` filters by `partnerId`, `tenantId`, `status`. `listTenantInvoices` filters by tenant, plan, partner, status, charge kind, and `includeAdjustments` (max 200 per page).
- New `deleteTenantInvoice`, `deleteTenantSubscription`, `refundTenantInvoice`. `getProjectPlans` returns `prices` and `system_generated`.
- Needs Apito engine with the partner program (system GraphQL operations listed above).

- **License:** the published npm identifier changes from MIT to Apache-2.0. The terms stay permissive and add the Apache patent grant. The `LICENSE` file was already the Apache-2.0 text.

## 3.14.5 — 2026-09-08

- **`mergePermanentListFilters`** drops previous permanent logical `or`/`and`
  groups (Select search stuffed into `permanentFilters`). Clearing or retyping
  no longer AND-stacks the first query.

---

## 3.14.4 — 2026-09-07

- **Dates:** `serializeApitoDateValue` keeps offset ISO (`+06:00`) instead of rewriting to UTC `Z`, so SQLite lexicographic `date between` matches Dhaka calendar-day filters (sample food orders and lab orders).

## 3.14.3 — 2026-09-07

- **Vertical import:** `validateImportRows` no longer treats blank identity cells as required on flattened continuation rows (`verticalGroups`). Those cells stay empty and disabled; required still applies on the group header row.

## 3.14.2 — 2026-09-06

- **`allFieldRoles`** on `buildCasbinPolicyFromSnapshot` / `createApitoCasbinEnforcer`. Emits `p, role, */*, field` so Refine field gates work when the engine snapshot has no field policies. Shop staff pass `["manager"]`.
- **Import/export extra columns** — `getExportHeaders` appends keys present on rows but missing from `config.columns`; `mapParsedRows` / `validateImportRows` keep unmapped raw headers (extra variant fields).

## 3.14.1 — 2026-09-02

- **`updateTenantSubscription`** accepts optional `partnerId` and `currentPeriodEnd` (empty string clears period end).
- **`partner_id` is Console admin only.** Client apps (Astro, Flutter) omit it.
- Catalog reads (`searchTenantsByDomain` / `searchTenants` / `getTenants`) skip `partner_id` unless `{ includePartner: true }`.
- `createTenant` / `updateTenant` put `partner_id` in the GraphQL document only when `partnerId` is passed.

## 3.14.0 — 2026-09-01

- **Workspace partners** — `searchPartners` / `createPartner` / `updatePartner` (system GraphQL, no `project_id`). Channel partners require **email**; **name** defaults to email when omitted (Google OIDC).
- **`commission_percent`** — optional partner share 0–100 (`createPartner` / `updatePartner`). Direct is always 0. Catalog APIs require **Enterprise** or **super admin**; `createTenantSubscription` still defaults to Direct for every plan.
- **`partner_id`** on tenant catalog rows and `createTenant` / `updateTenant` / `createTenantSubscription`. Empty partner defaults to engine **Direct**.
- `updateTenant` may send `partnerId` alone.

## 3.13.0 — 2026-09-01

- **ApitoProjectPayment GraphQL** — `createTenantSubscription`, `updateTenantSubscription`,
  `createTenantInvoice`, `listTenantSubscribers`, `listTenantInvoices`,
  `getProjectPaymentProviders` (parity with Console monetization).
- **`cancelTenantSubscription`** — GraphQL when only `subscriptionId` is passed (manual/cash
  ledger); REST Play/Paddle path unchanged when `projectId` + `tenantId` are set.
- **`searchUsers`** — selection includes `username`.

## 3.12.1 — 2026-08-11 (Unreleased)

- **ApitoProjectPayment REST** — `verifyProjectPayment`, `getTenantSubscription`,
  `cancelTenantSubscription` + `ProjectTenantSubscription` / `deriveSystemAPIBaseURL`.
  Engine origin paths under `/system/v1/project-payment/...` (not `/secured` files).
- **`updateTenant`** — rejects `planTier` client-side (engine ledger-driven plan changes). Mutation no longer sends `plan_tier`. Name/data/domain unchanged.
- **Docs** — `searchTenants(status: 'idle')` and `last_login_at` are engine additive; optional adopt when apps need Idle UI (Console already uses system GraphQL).

## 3.12.0 — 2026-08-10

- **`@apito-io/js-admin-sdk/access`** — plan tiers, `EffectivePermissionsSnapshot`,
  `canFromSnapshot`, Casbin policy builder (`extraListResources`),
  `createApitoCasbinEnforcer`, `annotateMenuItemsByPlan`, quota/grace helpers.
- **`client.myEffectivePermissions()`** + React `CasbinProvider` / `useCan` / `PlanGate`.

## 3.11.10 — 2026-08-05

- `oauthState(projectId, provider)` + `loginUser` auth methods `facebook`/`github`/`x`/`linkedin`.

## 3.11.9 — 2026-08-05

- Nested relation GraphQL keys: snake_case (`food_category` / `food_category_list`); `apitoRelationFilterGraphQLKey`.
- Fetcher: throw on unusable mutation data (`createX: null` + errors) via `GraphQLError` / `hasUsableGraphQLData`.
- Includes 3.11.8: list sort emits `ASC`/`DESC` for `SORT_ENUM`.


# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [3.11.7] - 2026-07-29

### Fixed

- **`useListPage` permanent filter sync** — effect depends on filter *content*
  (`JSON.stringify` key) only, not the array reference. Stops Maximum update
  depth loops when Select search / option refresh passes a new filters array
  with the same contents (e.g. a tag select).

- **`createBearerApitoFetcher` / `apitoGraphQLRequest`** — HTTP 200 responses with
  `errors` and only-null top-level `data` (e.g. `{ createImport: null }`) now throw
  `GraphQLError` instead of looking like success. Partial query roots with nested
  field errors still return so edit forms can hydrate.

### Changed

- **Nested GraphQL relation keys are snake_case** — `apitoRelationFilterGraphQLKey`,
  `apitoGraphqlConnectionFieldFromMetaKey`, and `formatApitoConnectionSubselections`
  emit `food_category` / `food_category_list` (not camel nested fields). Root ops stay
  lowerCamel (`foodCategoryList`). Apps should pass snake `connectionFields` keys and
  must not use `aliasFields` to remmap camel response keys.

## [3.11.6] - 2026-07-27

### Fixed

- **`canonicalizeModelName`** — already-canonical snake_case ids skip run-on rejection (parity with open-core 1.8.5; long singles like `indication`).
- **`createBearerApitoFetcher`** — when GraphQL returns `errors` with non-null `data`, prefer the payload so edit forms can hydrate partial results.

## [3.11.5] - 2026-07-26

### Fixed

- **`useFormPage` save reentrancy** — sync in-flight lock ignores overlapping `save()` calls so rapid double-clicks cannot create duplicate records before `isSaving` re-renders.

## [3.11.4] - 2026-07-23

### Changed

- Patch release aligning package version with vertical-import mid-level column work (see 3.11.2).

## [3.11.2] - 2026-07-23

### Added

- **Vertical mid-level columns** — `validateVerticalContinuationRows` accepts `midLevelColumns` / `requiredOnMid` (e.g. division fields within a class group).

## [3.11.1] - 2026-07-23

### Added

- **Vertical import groups** — `validateVerticalContinuationRows`, `groupVerticalImportRows`, `blankVerticalAnchorFields`, `isVerticalAnchorRow` for anchor + continuation CSV layouts (parent fields on first row only; continuation rows must leave identity columns blank).

## [3.11.0] - 2026-07-21

### Added

- **Project-scoped access-token requests** — `ClientConfig.projectId`, `executeGraphQL(..., { projectId })`, and request options send `X-Apito-Project-Id`. Methods with an explicit `projectId` use that same value for the request header.
- **Headless fetcher scopes** — `createBearerApitoFetcher` sends `X-Use-Cookies: false` and accepts optional `projectId` / `tenantId` headers.

### Changed

- **Unified `apt_` access tokens (hard cut)** — `authHeaders()` sends `apt_` tokens as `Authorization: Bearer` + `X-Use-Cookies: false` only; dropped the compatibility `X-Apito-Key` dual header for `apt_` tokens. `ClientConfig.accessToken` is the preferred field (alias: `apiKey` set to an `apt_...` value). Legacy `cli-`/`sdk-`/`mcp-` prefixed keys now throw `TOKEN_FORMAT_RETIRED` from the constructor instead of being sent to the engine. Plain project API keys (no recognized prefix) are unaffected and still use `X-Apito-Key`.

## [3.10.0] - 2026-07-13

### Added

- **`getTenant(projectId, tenantId, status?)`** — load one SaaS catalog tenant by exact id via system `searchTenants` (default `status`: `active`). Returns `null` when no exact id match.
- **List `_key` filters** — `buildApitoFilterVariables` / `buildListQueryVariables` map Refine `{ field: "_key" }` to GraphQL `$_key` / `$_keyCount` (not `where`). `DocumentBuilder` list queries declare those args for Select defaultValue hydration.

### Fixed

- **`mergePermanentListFilters`** — permanent field/relation filter merge when list permanent filters change shape.

## [3.9.0] - 2026-07-13

### Changed

- **`deleteTenant`** — documented and implemented as **soft delete** (`status=deleted`). Content and mirror rows remain until Console hard delete.
- **`searchTenants`** — optional `status` argument (`active`, `deleted`, `all`).

## [3.8.0] - 2026-07-11

### Added

- **`searchTenants(projectId, limit?, offset?, q?, status?)`** — paginated SaaS catalog search with `count` and optional free-text filter (`name`, `id`, `domain`, `data`). Optional `status`: `active` (default), `deleted`, or `all`. Complements `getTenants` (full list) and `searchTenantsByDomain` (exact domain).
- **`searchUsers` optional `q`** — 5th argument filters email, username, phone, or id (case-insensitive contains). Parity with engine `searchUsers` GraphQL.

## [1.0.4] - 2026-07-07

### Added

- **`orCrudFilter` / `andCrudFilter`** — build Refine-style logical filter groups for Apito GraphQL `where.OR` / `where.AND`.
- **`CrudLogicalCrudFilter`** type and **`isLogicalCrudFilter`** guard.

### Fixed

- **`buildWhereFromFilters`** — logical `or` / `and` filters are no longer dropped (previously only field filters were emitted).
- **`serializeApitoDateValue`** — preserve explicit timezone offsets in datetime strings (e.g. `+06:00`) instead of normalizing everything to UTC `Z`, so list `between` filters align with stored values.

## [3.7.1] - 2026-06-22

### Changed

- **Cloudflare Workers v1 (`cloudflare_full`)** — Document engine compatibility: `generateTenantToken` and related tenant catalog mutations return `tenant management is not available on Cloudflare Workers v1`. `loginUser` password/general path is unchanged on Workers; Google paths (`authMethod: 'google'` / `'google_id_token'`, plus `googleOAuthState`) return `google login is not available on Cloudflare Workers v1`. No SDK API or signature changes — use the native/pro engine for tenant provisioning and Google end-user login, or handle these GraphQL errors when targeting a Workers URL.

## [3.7.0] - 2026-06-11

### Added

- **`tenantId` on user CRUD** — optional `tenantId` on `searchUsers` (4th arg), `CreateUserParams`, and `UpdateUserParams`; sent as GraphQL `tenant_id` on pro SaaS engines. Omit on general projects. Required for correct SaaS migrations when catalog tenant is known (otherwise engine may default to first active tenant on `createUser`).

### Changed

- **Docs** — README auth table and CONTRACT note tenant-aware `searchUsers` / `createUser` / `updateUser`.

## [3.6.1] - 2026-06-15

### Changed

- **`loginUser` Google auth (engine behavior)** — When `authMethod` is `google` or `google_id_token` and no user matches `google_sub`, the engine requires a verified Google email, then auto-links an existing project user with the same normalized email (password unchanged) or creates a new Google user. New GraphQL errors: `google email not verified`, `google account already linked to another user`, `multiple users matched this email`. No SDK signature changes; handle these in client error handling.
- **`createUser` / `updateUser` uniqueness (engine behavior)** — Open-core projects now reject duplicate email and phone project-wide (aligned with pro). Stable GraphQL errors: `email already exists for this project`, `phone already exists for this project`. No schema or SDK API changes.

## [3.6.0] - 2026-06-08

### Added

- **`loginUser` `tenantId`** — optional `tenantId` on `LoginUserParams`; passed as GraphQL `tenant_id` on system `loginUser`. Required by engine for SaaS projects with per-tenant separate databases.

### Changed

- **Docs** — README auth table notes per-tenant DB login requires `tenantId`.

## [3.5.0] - 2026-06-05

### Added

- **`loginUser` `google_id_token`** — native mobile Google sign-in via `idToken` on `LoginUserParams`.

### Changed

- **Project files REST** — default `restBaseURL` resolves to `/secured` (was `/system` when GraphQL used `/system/graphql`). Full paths: `/secured/files/upload|list|delete`.

## [3.4.0] - 2026-06-05

### Added

- **Naming engine** — `src/naming/apitoGraphqlNames.ts` (shared contract with Flutter/Go/refine-apito); golden vectors in `test/fixtures/naming_vectors.json`.
- **Operation emitter** — `npm run gen:operations` reads `schema/apito_introspection.json`, writes `codegen/schema.graphql`, `codegen/introspection.normalized.json`, and `codegen/operations/{model}.graphql` (5 ops per model).
- **graphql-codegen pipeline** — `npm run gen:types` → `src/generated/types.ts`, `sdk.ts`, `hooks.ts`; `npm run gen` runs both.
- **TanStack React Query v5 hooks** — optional peer `@tanstack/react-query`; `createApitoFetcher` / `useApitoFetcher` / `getSdk` exported from `src/generated/`.
- **Public exports** — `DocumentBuilder`, `parseIntrospection`, naming helpers, and generated types/hooks from package root.

### Changed

- **Cross-SDK contract** — documented in [CONTRACT.md](CONTRACT.md) and [SYNC_SUMMARY.md](SYNC_SUMMARY.md).

## [3.3.0] - 2026-05-28

### Changed

- **Project files storage** — Document and export REST path constants (`FILES_*_PATH`). File metadata is persisted in the **project DB** `files` table (engine migration from system DB); REST URLs were `/system/files/*` at this release (**moved to `/secured/files/*` in 3.5.0**). SaaS callers should pass `tenantId` on the client config.

## [3.2.0] - 2026-05-18

### Fixed

- **Astro / Cloudflare Workers (`require is not defined`)** — ESM build (`dist/index.mjs`) now bundles axios for browser/worker runtimes. `package.json` `exports` prefer ESM for `workerd`, `worker`, `browser`, and `default`. Node CJS (`dist/index.js`) still externalizes axios for `require()`.

### Added

- README section: **Astro / Cloudflare Workers** (import ESM, Vite alias tips).

## [3.1.0] - 2026-05-17

### Changed (breaking)

- **Removed storage settings GraphQL** — `getProjectStorageSettings` and `updateProjectStorageSettings` dropped from the SDK.
- **File API renamed** — `uploadFile`, `listFiles`, `deleteFiles` (was `*SystemFile*`).

### Migration

| v3.0.0 | v3.1.0 |
|--------|--------|
| `getProjectStorageSettings` | removed |
| `updateProjectStorageSettings` | removed |
| `uploadSystemFile` | `uploadFile` |
| `listSystemFiles` | `listFiles` |
| `deleteSystemFiles` | `deleteFiles` |
| `SystemFile` | `File` |
| `SystemFileUploadParams` | `UploadFileParams` |
| `SystemFilesListResponse` | `FilesListResponse` |
| `DeleteSystemFilesResponse` | `DeleteFilesResponse` |

## [3.0.0] - 2026-05-17

### Changed (breaking)

- **Tenant-user API renamed to User API** — aligned with engine open-core migration. All `*TenantUser*` types and methods renamed (e.g. `loginUser`, `searchUsers`, `createUser`, `updateUser`, `deleteUser`).
- **`googleOAuthState`** replaces `tenantGoogleOAuthState`.
- **`updateUser`** no longer accepts `password`; use **`resetUserPassword`**.

### Added

- **`resetUserPassword(userId, password)`**
- **`getProjectStorageSettings`**, **`updateProjectStorageSettings`**
- **`uploadSystemFile`**, **`listSystemFiles`**, **`deleteSystemFiles`** — `/system/files` REST (`restBaseURL` optional)
- Examples: `examples/users/`, `examples/system_files/` (replaces `examples/tenant_users/`)

### Migration

| v2.7.x | v3.0.0 |
|--------|--------|
| `loginTenantUser` | `loginUser` |
| `TenantGoogleOAuthState` / `tenantGoogleOAuthState` | `googleOAuthState` |
| `searchTenantUsers` | `searchUsers` |
| `createTenantUser` | `createUser` |
| `updateTenantUser` (+ password) | `updateUser` + `resetUserPassword` |
| `deleteTenantUser` | `deleteUser` |
| `TenantUser` | `User` |

## [2.7.0] - 2026-05-08

### Changed (breaking)

- **Tenant Google login** no longer uses **`loginTenantUserGoogle`**. Use **`loginTenantUser`** with **`authMethod: 'google'`**, **`code`**, and **`state`** after the browser returns from Google OAuth. Call **`tenantGoogleOAuthState(projectId)`** first to obtain **`state`** for the authorize URL.
- **`TenantLoginParams`**: **`password`** optional when using Google flow; added **`code`**, **`state`**.

### Removed

- **`loginTenantUserGoogle`** (engine removed the mutation).

## [2.6.0] - 2026-05-09

### Changed (breaking)

- **Tenant catalog users** aligned with Apito Engine Pro GraphQL: **`TenantUser`** includes **`phone`** ( **`username`** removed). **`loginTenantUser`** now takes **`TenantLoginParams`**: **`{ projectId, password, email?, phone?, authMethod? }`** matching system **`loginTenantUser`** (email vs phone per project Authentication settings).
- **`createTenantUser`** is now **`(projectId, CreateTenantUserParams)`** (**`password`**, optional **`role`**, **`email`**, **`phone`**); **`username`** argument removed.

### Added

- **`updateTenantUser`**, **`deleteTenantUser`** (system **`updateTenantUser`** / **`deleteTenantUser`**; project scope comes from the API key).

### Migration examples

Use `loginTenantUser({ projectId, password, email: 'you@corp.com' })` or `{ phone: '+1...' }` per catalog sign-in mode. Use `createTenantUser(projectId, { password: '…', email: '…', role: 'member' })`.

## [2.5.0] - 2026-05-09

### Changed (breaking)

- **`generateTenantToken`**: signature is now **`(tenantId, duration?, role?)`**, aligned with engine `generateTenantToken` (`tenant_id`, `duration`, optional `role`). Removed the unused legacy **`token`** first argument; GraphQL mutation now passes optional **`role`**.

## [2.4.0] - 2026-05-09

### Changed (breaking)

- **`searchTenantsByDomain`**: now `(projectId, domain)` only; returns **`TenantByDomainResponse`** `{ tenant: ... | null }` (exact match, no pagination). Replaces list + `count`.

### Engine parity (documented)

- System GraphQL **`createTenant`** / **`updateTenant`**: optional **`domain`** is validated for uniqueness within the project (see README).

## [2.3.0] - 2026-05-09

### Added

- **Pro tenant catalog search by domain**: `searchTenantsByDomain`; types `TenantCatalogSearchRow`, `TenantsByDomainResponse`.

## [2.2.0] - 2026-05-08

### Added

- **Pro tenant catalog users** (parity with Go SDK): `loginTenantUser`, `loginTenantUserGoogle`, `searchTenantUsers`, `createTenantUser`; types `TenantUser`, `TenantLoginResponse`, `TenantUsersResponse`.
- **`examples/tenant_users`**: Node example listing tenant users (and optional password login) via the same env vars as the Go sample.

### Tests

- Jest: **`Tenant users (Pro)`** block in `src/__tests__/client.test.ts` — integration-style calls when `process.env.APITO_PROJECT_ID` is set; otherwise logs and continues.

## [2.1.2] - 2026-04-18

### Fixed

- `generateTenantToken`: align GraphQL with the engine (`tenant_id` + required `duration` as `YYYY-MM-DD`); remove obsolete `token` mutation argument. Default expiry is one calendar year ahead in UTC. Legacy first parameter is ignored (auth uses `X-Apito-Key` / client `apiKey`).

## [2.1.1] - 2026-04-02

### Fixed

- TypeScript 6 + `tsup` DTS: use `moduleResolution` `bundler` (replaces deprecated `node` / `node10`) and `ignoreDeprecations` `6.0` so declaration emit succeeds when tooling merges deprecated options such as `baseUrl` (`prepare` / `pnpm install` / `npm run build`)

## [2.1.0] - 2026-04-02

### Added

- Public `ApitoClient.executeGraphQL()` for arbitrary admin/system GraphQL (e.g. plugin-registered mutations) with optional per-call `tenantId`
- `InjectedDBOperationInterface` now includes `executeGraphQL` for parity with embedders

## [2.0.0] - 2026-04-02

### Changed

- **BREAKING**: npm package renamed from `@apito-io/js-internal-sdk` to `@apito-io/js-admin-sdk`
- GitHub repository identity: `github.com/apito-io/js-admin-sdk` (clone directory: `js-admin-sdk`)
- Pairing: plugin build SDK is published as `@apito-io/js-plugin-build-sdk` ([`js-plugin-build-sdk`](https://github.com/apito-io/js-plugin-build-sdk))

## [1.2.1] - 2026-04-02

### Changed

- Publish to npm as `@apito-io/js-internal-sdk` (aligned with `@apito-io/js-apito-plugin-sdk` scope)
- Repository metadata targets `github.com/apito-io/js-internal-sdk`
- GitHub Actions: CI on pull requests, publish and GitHub Release on `v*` tags ([`.github/workflows/publish.yml`](.github/workflows/publish.yml))
- Dependabot weekly npm updates ([`.github/dependabot.yml`](.github/dependabot.yml))
- Dev dependency refresh (Jest 30, current TypeScript 5.9.x, `npm audit` clean)

### Added

- [`RELEASE.md`](RELEASE.md) release checklist; [`release.sh`](release.sh) helper to tag and push

## [1.2.0] - 2025-10-19

### Changed

- **BREAKING**: Synchronized JS SDK to match Go SDK v1.2.0 exactly
- Updated `createNewResource()` to use `upsertModelData` mutation (matching Go SDK)
- Updated `getRelationDocuments()` to use `getModelData` query with connection parameter (matching Go SDK)
- Updated `updateResource()` mutation parameter order to match Go SDK
- Updated `deleteResource()` mutation name to `DeleteData` (matching Go SDK)
- Added validation checks for required parameters in `createNewResource()` and `updateResource()`

### Removed

- **BREAKING**: Removed `sendAuditLog()` method (not present in Go SDK)
- Removed `AuditData` interface (not used in Go SDK)

### Added

- Added `version.ts` file with `Version` constant and `getVersion()` function (matching Go SDK structure)
- Exported `Version` and `getVersion` from main index
- Enhanced error messages to match Go SDK patterns

### Tests

- Completely rewrote test suite to match Go SDK test structure
- Removed all mocked responses - now uses real API calls (matching Go SDK approach)
- Added same test constants (BaseURL, APIKey) as Go SDK
- Added Task, Product, and User interfaces matching Go SDK test types
- Implemented all core method tests with real API integration
- Added typed operations integration tests
- Added error handling validation tests
- Tests now log results like Go SDK (with ✅ success indicators)

### Fixed

- Fixed GraphQL query structures to match exactly with Go SDK implementation
- Fixed variable naming and parameter passing to match Go SDK conventions

## [1.0.0] - 2024-07-15

### Added

- Initial release of the Apito JavaScript SDK
- Complete implementation matching the Go SDK functionality
- TypeScript support with full type definitions
- Core client with all GraphQL operations
- Typed operations for type-safe development
- Comprehensive error handling
- Environment variable support
- Basic and advanced examples
- Full documentation and README
- MIT License

### Features

- `getSingleResource()` - Get single resource by ID
- `searchResources()` - Search resources with filtering
- `createNewResource()` - Create new resources
- `updateResource()` - Update existing resources
- `deleteResource()` - Delete resources
- `getRelationDocuments()` - Get related documents
- `generateTenantToken()` - Generate tenant tokens
- `debug()` - Debug functionality

### Type Safety

- Generic typed methods for all operations
- TypeScript interfaces for all data structures
- Error type definitions
- Configuration type definitions

### Error Handling

- Custom error classes for different error types
- GraphQL error parsing
- HTTP error handling
- Validation error handling

### Documentation

- Comprehensive README with examples
- TypeScript documentation
- API reference
- Quick start guide
- Advanced usage examples
