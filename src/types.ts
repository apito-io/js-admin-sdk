/**
 * Type definitions for the Apito JavaScript SDK
 */

export interface MetaField {
  created_at: string;
  updated_at: string;
  status: string;
  revision?: string;
  revision_at?: string;
  root_revision_id?: string;
}

export interface DefaultDocumentStructure {
  _key?: string;
  _id?: string;
  data: any;
  meta?: MetaField;
  id: string;
  expire_at?: string | number;
  relation_doc_id?: string;
  last_revision_doc_id?: string;
  type?: string;
  tenant_id?: string;
  tenant_model?: string;
}

export interface SearchResult {
  results: DefaultDocumentStructure[];
  count: number;
}

export interface TypedDocumentStructure<T> {
  _key?: string;
  _id?: string;
  data: T;
  meta?: MetaField;
  id: string;
  expire_at?: string | number;
  relation_doc_id?: string;
  last_revision_doc_id?: string;
  type?: string;
  tenant_id?: string;
  tenant_model?: string;
}

export interface TypedSearchResult<T> {
  results: TypedDocumentStructure<T>[];
  count: number;
}

export interface Filter {
  page?: number;
  offset?: number;
  limit?: number;
  order?: string;
  min?: number;
  max?: number;
  category?: string;
}

export interface GraphQLErrorLocation {
  line: number;
  column: number;
}

export interface GraphQLError {
  message: string;
  locations?: GraphQLErrorLocation[];
  path?: (string | number)[];
  extensions?: Record<string, any>;
}

export interface GraphQLResponse {
  data?: any;
  errors?: GraphQLError[];
}

export interface CreateAndUpdateRequest {
  id?: string;
  model: string;
  payload: any;
  connect?: Record<string, any>;
  disconnect?: Record<string, any>;
  singlePageData?: boolean;
  forceUpdate?: boolean;
  /**
   * Secured updates default to delta mode. Pass false when replacing a
   * repeated field outright. Delta mode matches rows by `_id` and rejects
   * a stored row list it cannot index.
   */
  deltaUpdate?: boolean;
}

/** Project end-user from engine system DB (table project_users). */
export interface User {
  id: string;
  email?: string;
  phone?: string;
  username?: string;
  role: string;
  tenant_id?: string;
  provider?: string;
  status?: string;
  created_at?: string;
  updated_at?: string;
}

/** Login via system GraphQL `loginUser`. Password path: use `email` or `phone` per project settings. OAuth code path: `authMethod` `google`|`facebook`|`github`|`x`|`linkedin` with `code`+`state` (get `state` via `oauthState` / `googleOAuthState`). Native mobile Google: `authMethod: 'google_id_token'`, `idToken`. Native mobile Facebook: `authMethod: 'facebook_access_token'`, `accessToken`. SaaS per-tenant separate DB: pass `tenantId`. */
export interface LoginUserParams {
  projectId: string;
  tenantId?: string;
  password?: string;
  email?: string;
  phone?: string;
  authMethod?: string;
  code?: string;
  state?: string;
  idToken?: string;
  /** Facebook user access token from the native Facebook SDK. */
  accessToken?: string;
}

export interface GoogleOAuthStateResponse {
  state: string;
}

/** Pre-login project runtime for one platform. Extras are one-key objects. */
export interface ClientRuntime {
  platform: string;
  min_version_name: string;
  min_build_number: number;
  force_update: boolean;
  store_url: string;
  message_en: string;
  message_bn: string;
  maintenance: boolean;
  maintenance_hours: number;
  extras: Array<Record<string, string>>;
}

export interface CreateUserParams {
  /** Engine rejects duplicate email project-wide: `email already exists for this project`. */
  password: string;
  role?: string;
  email?: string;
  phone?: string;
  /** Pro SaaS: catalog tenant id; sent as GraphQL `tenant_id`. Omit on general projects. */
  tenantId?: string;
}

/** Optional fields for `updateUser`; omitted keys are not sent. Engine rejects duplicate email/phone project-wide. */
export interface UpdateUserParams {
  email?: string;
  phone?: string;
  role?: string;
  /** Pro SaaS: catalog tenant scope; sent as GraphQL `tenant_id`. */
  tenantId?: string;
}

export interface LoginUserResponse {
  token: string;
  user?: User;
}

export interface UsersResponse {
  users: User[];
  count: number;
}

export interface File {
  /** Project-scoped file id (metadata in project DB files table). */
  id: string;
  file_type: string;
  file_name: string;
  file_extension?: string;
  content_type?: string;
  size: number;
  url: string;
  created_by?: string;
  created_at?: string;
}

export interface FilesListResponse {
  files: File[];
  total: number;
}

export interface UploadFileParams {
  fileName: string;
  content: Uint8Array | ArrayBuffer;
  fileType?: string;
}

export interface DeleteFilesResponse {
  success: boolean;
  deleted_ids: string[];
  storage_failed?: string[];
  message?: string;
}

/**
 * Values plugins keep on a tenant or subscription: plugin id → field key → value.
 * Installed plugins declare the fields (manifest `contributions.record_fields`).
 */
export type PluginFieldValues = Record<string, Record<string, unknown>>;

/**
 * Change to plugin fields: plugin id → field key → value. A `null` value removes the key;
 * keys you leave out keep their value.
 */
export type PluginFieldChanges = Record<string, Record<string, unknown | null>>;

/** List filter on one plugin field. Without `value`: rows that have the field. */
export interface PluginFieldFilter {
  plugin: string;
  key: string;
  /** Compared as text (a number field matches its decimal form). */
  value?: string;
}

/** One SaaS catalog tenant row from searchTenantsByDomain or searchTenants. */
export interface TenantCatalogSearchRow {
  id: string;
  name: string;
  status?: string;
  domain?: string;
  /** Control-plane plan: free | paid | paid_plus | ultra */
  plan_tier?: string;
  /** Operator amount off the catalog price of plan_tier. Default 0. */
  subscription_discount?: number;
  /**
   * Workspace partner id (Direct when empty). Console admin select this.
   * Client apps (Astro, Flutter) never request it — omit `includePartner`.
   */
  partner_id?: string;
  suspended_at?: string | null;
  suspension_reason?: string | null;
  /** Plugin fields (searchTenants, createTenant, updateTenant). */
  plugin_fields?: PluginFieldValues | null;
  icon?: string;
  data?: string;
  created_at?: string;
}

export interface SearchTenantsResponse {
  tenants: TenantCatalogSearchRow[];
  count: number;
}

export interface TenantByDomainResponse {
  tenant: TenantCatalogSearchRow | null;
}

/** One SaaS catalog tenant row from getTenants (includes icon). */
export interface TenantCatalogListItem {
  id: string;
  name: string;
  domain?: string;
  plan_tier?: string;
  /** Console admin only. Client apps omit `includePartner`. */
  partner_id?: string;
  icon?: string;
  data?: string;
}

/** Opt-in for catalog `partner_id`. Required for Console admin; unused by client apps. */
export interface TenantCatalogPartnerOptions {
  includePartner?: boolean;
}

export interface SearchTenantsOptions extends TenantCatalogPartnerOptions {
  /** Only tenants with this plugin field. */
  pluginField?: PluginFieldFilter;
}

export interface GetTenantsResponse {
  tenants: TenantCatalogListItem[];
}

export interface CreateTenantParams {
  name: string;
  data?: string;
  domain?: string;
  /** free | paid | paid_plus | ultra (default free on engine). */
  planTier?: string;
  /** Workspace partner id. Empty defaults to Direct. Console admin only. */
  partnerId?: string;
  /** Plugin fields for the new tenant. */
  pluginFields?: PluginFieldValues;
}

export interface UpdateTenantParams {
  name?: string;
  data?: string;
  domain?: string;
  /** Workspace partner id. Empty defaults to Direct. Console admin only. */
  partnerId?: string;
  /** Operator amount off the catalog price of plan_tier. Must be >= 0. */
  subscriptionDiscount?: number;
  /** Plugin field changes (null removes a key). */
  pluginFields?: PluginFieldChanges;
  /**
   * @deprecated Engine rejects `plan_tier` on `updateTenant` (ledger-driven entitlement).
   * Passing this throws client-side; use createTenantSubscription / cancel / Play verify.
   */
  planTier?: string;
}

/** Public GraphQL `myTenant` for the authenticated app-user token. */
export interface MyTenant {
  id: string;
  name?: string;
  domain?: string;
  status?: string;
  plan_tier?: string;
}

/** ApitoProjectPayment ledger row (REST). */
export interface ProjectTenantSubscription {
  id?: string;
  project_id?: string;
  tenant_id?: string;
  plan_tier?: string;
  provider?: string;
  status?: string;
  billing_contact_user_id?: string;
  external_subscription_id?: string;
  product_id?: string;
  current_period_start?: string;
  current_period_end?: string;
  cancel_at?: string;
  created_by?: string;
  notes?: string;
  partner_id?: string;
  billing_interval_months?: number;
  /** Hourly job opens the next manual period when on. */
  auto_renew?: boolean;
  /** draft | issued | paid | void — status of the invoice auto-renew writes. */
  auto_renew_invoice_status?: string;
  payment_required?: boolean;
  /** Monthly price that replaces the plan price (0 or absent = plan price). */
  custom_monthly_amount?: number;
  custom_currency?: string;
  /** Plugin fields. */
  plugin_fields?: PluginFieldValues | null;
  /** Approved below-minimum request this price used. */
  price_approval_id?: string;
  /** revenue, demo, comp or test. Demo, comp and test bill nothing. */
  billing_purpose?: SubscriptionBillingPurpose;
  manage_url?: string;
  created_at?: string;
  updated_at?: string;
  /** End of the free trial (status `trialing`). No invoice until then. */
  trial_ends_at?: string;
  /** Price the first invoice after the trial uses. */
  next_invoice_amount?: number;
  next_invoice_currency?: string;
  /** Days after the period end before payment is required. Null = project default. */
  grace_days?: number | null;
  /** grace_days, or the default (3) when unset. */
  effective_grace_days?: number;
  /** When this row stopped being live (status `ended`). */
  ended_at?: string;
  /** Subscription that replaced this one. */
  replaced_by?: string;
  /** Subscription this one replaced. */
  replaces?: string;
  /** Sum of open (draft/issued) invoices. Present on list results. */
  due_amount?: number;
  open_invoice_count?: number;
  last_paid_at?: string;
  /** Payment transactions linked to this subscription (detail query only). */
  transactions?: SubscriptionTransaction[];
}

/** trialing | active | past_due are live; a tenant has at most one live subscription. */
export type TenantSubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'expired'
  | 'ended';

export const LIVE_SUBSCRIPTION_STATUSES: readonly TenantSubscriptionStatus[] = [
  'trialing',
  'active',
  'past_due',
];

export interface SubscriptionTransaction {
  id?: string;
  provider?: string;
  flow?: string;
  status?: string;
  amount?: number;
  currency?: string;
  verified_amount?: number;
  provider_payment_id?: string;
  error_message?: string;
  created_at?: string;
  completed_at?: string;
  invoice_id?: string;
  fulfillment_status?: string;
}

export interface VerifyProjectPaymentParams {
  projectId: string;
  tenantId: string;
  productId: string;
  purchaseToken: string;
  packageName: string;
  provider?: string;
  billingContactUserId?: string;
}

export interface CancelTenantSubscriptionParams {
  projectId: string;
  tenantId: string;
  mode?: 'cancel' | 'revoke' | string;
  subscriptionId?: string;
  forceLedgerOnly?: boolean;
}

/** System GraphQL `cancelTenantSubscription` (manual / ledger). REST cancel still uses `CancelTenantSubscriptionParams`. */
export interface CancelTenantSubscriptionGraphQLParams {
  subscriptionId: string;
  mode?: 'cancel' | 'revoke' | string;
  forceLedgerOnly?: boolean;
}

/** System GraphQL `ProjectTenantInvoice`. */
export interface ProjectTenantInvoice {
  id?: string;
  subscription_id?: string;
  project_id?: string;
  tenant_id?: string;
  plan_tier?: string;
  amount?: number;
  currency?: string;
  status?: string;
  provider?: string;
  billing_purpose?: string;
  /** subscription | setup */
  charge_kind?: string;
  /** Months a subscription invoice pays for (prepaid 3/6/12). */
  months_covered?: number;
  refunded_at?: string;
  external_payment_id?: string;
  notes?: string;
  issued_at?: string;
  paid_at?: string;
  created_at?: string;
  updated_at?: string;
  /** List queries only. */
  tenant_name?: string;
  plan_name?: string;
}

export interface ProjectPaymentProviders {
  project_id?: string;
  webhook_urls?: Record<string, string> | null;
  updated_at?: string;
}

export interface UpdateProjectPaymentProvidersParams {
  googlePlay?: Record<string, unknown>;
  paddle?: Record<string, unknown>;
  custom?: Record<string, unknown>;
}

/** Hosted checkout row. The browser redirect is not proof; `status` is. */
export interface PaymentTransaction {
  transaction_id: string;
  redirect_url?: string;
  /** Engine review page. Present when checkout asked for `reviewPage`. */
  checkout_url?: string;
  status: string;
}

export function paymentStatusIsTerminal(status: string | undefined): boolean {
  switch ((status ?? '').trim()) {
    case 'succeeded':
    case 'failed':
    case 'canceled':
    case 'expired':
      return true;
    default:
      return false;
  }
}

/** OSS POST .../providers/:provider/checkout. The client does not send an amount. */
export interface BeginHostedPaymentParams {
  projectId: string;
  provider: string;
  flow?: string;
  productKey?: string;
  idempotencyKey?: string;
}

/** Secured `beginMyHostedPayment`. Price and tenant come from the server. */
export interface BeginTenantHostedPaymentParams {
  projectId: string;
  tenantId: string;
  provider: string;
  planTier?: string;
  productKey?: string;
  flow?: string;
  clientPlatform?: string;
  /** Shop URL the browser opens after the engine finishes with the provider. */
  returnUrl?: string;
  /** Record the payment and return `checkout_url` without calling the provider. */
  reviewPage?: boolean;
  /** Restaurant or shop profile. The engine fills any field left blank. */
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerAddress?: string;
}

/** Body for POST .../providers/custom/submit. The app-user session calls this. */
export interface SubmitCustomPaymentParams {
  projectId: string;
  tenantId: string;
  email?: string;
  plan: string;
  amount: number;
  currency: string;
  periodMonths: number;
  paymentReference: string;
}

export interface ListTenantSubscribersResponse {
  total: number;
  subscriptions: ProjectTenantSubscription[];
}

export interface ListTenantInvoicesResponse {
  total: number;
  invoices: ProjectTenantInvoice[];
}

export interface CreateTenantSubscriptionParams {
  tenantId: string;
  planTier: string;
  billingContactUserId?: string;
  notes?: string;
  issueInvoice?: boolean;
  amount?: number;
  currency?: string;
  /**
   * revenue (default): a paying customer. demo: a demo account for a set period. comp: free on
   * purpose. test: our own test account. Demo, comp and test bill 0 on every invoice and renewal,
   * so leave amount, customMonthlyAmount and setupAmount empty for them.
   */
  billingPurpose?: SubscriptionBillingPurpose;
  /** Workspace partner id. Empty uses tenant.partner_id or Direct. */
  partnerId?: string;
  /** Manual renewal length. Allowed: 1, 3, 4, 6, 12. Omit for monthly. */
  billingIntervalMonths?: number;
  /**
   * Monthly price that replaces the plan price. Every invoice and renewal bills
   * customMonthlyAmount × billingIntervalMonths. Partner deals need it.
   */
  customMonthlyAmount?: number;
  /** Issues a separate setup invoice. */
  setupAmount?: number;
  /** Approved below_minimum change request for this tenant. */
  priceApprovalId?: string;
  /**
   * Go past the partner price rule (below the product minimum, or the plan price for a partner
   * customer). Recorded as an approved request with this reason.
   */
  priceOverrideReason?: string;
  /** Start a free trial of this many days (no invoice until it ends). */
  trialDays?: number;
  /** Start a free trial ending at this RFC3339 time (overrides trialDays). */
  trialEndsAt?: string;
  /** Days after the period end before payment is required (default 3, max 90). */
  graceDays?: number;
  autoRenew?: boolean;
  /** draft | issued | paid | void */
  autoRenewInvoiceStatus?: string;
  /**
   * End the tenant's live subscription and replace it with this one. Without it the
   * engine refuses when the tenant already has a live subscription.
   */
  replace?: boolean;
  /**
   * Plugin fields for the new subscription. A replacement inherits the replaced
   * subscription's fields; these change them key by key (null removes a key).
   */
  pluginFields?: PluginFieldChanges;
}

export interface UpdateTenantSubscriptionParams {
  subscriptionId: string;
  planTier?: string;
  status?: string;
  billingContactUserId?: string;
  notes?: string;
  /** Workspace partner id. Empty resolves to Direct on the engine. */
  partnerId?: string;
  /** RFC3339 UTC. Empty string clears the period end. */
  currentPeriodEnd?: string;
  /** Manual renewal length. Allowed: 1, 3, 4, 6, 12. */
  billingIntervalMonths?: number;
  autoRenew?: boolean;
  /** draft | issued | paid | void */
  autoRenewInvoiceStatus?: string;
  /** Grace days after the period end. null resets to the default (3). */
  graceDays?: number | null;
  /** Move the end of a running trial (status trialing only). RFC3339. */
  trialEndsAt?: string;
  /** Monthly price that replaces the plan price from the next invoice (0 = plan price). */
  customMonthlyAmount?: number;
  customCurrency?: string;
  /** Change a locked partner deal's plan or price directly; recorded as an approved request. */
  priceOverrideReason?: string;
  /** Plugin field changes (null removes a key). */
  pluginFields?: PluginFieldChanges;
}

export interface CreateTenantInvoiceParams {
  subscriptionId: string;
  amount: number;
  currency?: string;
  status?: string;
  provider?: string;
  notes?: string;
  billingPurpose?: string;
  /** subscription (default) | setup */
  chargeKind?: string;
  /** Months a subscription invoice pays for. */
  monthsCovered?: number;
}

/** A subscription's billing purpose. Demo, comp and test bill nothing and are not income. */
export type SubscriptionBillingPurpose = 'revenue' | 'demo' | 'comp' | 'test';

export interface ListTenantSubscribersParams {
  /** Active revenue subscriptions on a paid plan (default true). */
  payingOnly?: boolean;
  /** Only this purpose. */
  billingPurpose?: SubscriptionBillingPurpose;
  partnerId?: string;
  /** Only subscriptions with this plugin field. */
  pluginField?: PluginFieldFilter;
  tenantId?: string;
  status?: string;
  /** Max 200. */
  limit?: number;
  offset?: number;
}

export interface ListTenantInvoicesParams {
  subscriptionId?: string;
  tenantId?: string;
  tenantName?: string;
  planTier?: string;
  includeAdjustments?: boolean;
  partnerId?: string;
  /** Only invoices whose subscription has this plugin field. */
  pluginField?: PluginFieldFilter;
  /** draft | issued | paid | void */
  status?: string;
  /** subscription | setup */
  chargeKind?: string;
  /** Max 200. */
  limit?: number;
  offset?: number;
}

/** Workspace-global sales partner (not per-project). */
export interface ProPartner {
  id?: string;
  organization_id?: string;
  name?: string;
  email?: string;
  phone?: string;
  avatar_url?: string;
  status?: string;
  is_default?: boolean;
  /** Partner share of tenant subscription revenue (0–100). Direct is always 0. */
  commission_percent?: number;
  created_at?: string;
  updated_at?: string;
}

export interface SearchPartnersResponse {
  results: ProPartner[];
  total: number;
}

export interface InvoiceProfile {
  organization_id?: string;
  legal_name?: string;
  logo_url?: string;
  address?: string;
  phone?: string;
  extra_lines?: string;
  updated_at?: string;
}

export interface ProjectPlanPrice {
  currency: string;
  amount: number;
  default?: boolean;
}

/** One plugin's state for a project (`getPluginStatus`). */
export interface PluginStatus {
  plugin_id: string;
  project_id: string;
  title?: string | null;
  version?: string | null;
  /** The engine has the plugin installed. */
  installed: boolean;
  /** The plugin's process is running. */
  running: boolean;
  /** The plugin is activated in this project. */
  activated: boolean;
}

export interface ProjectPlan {
  id?: string;
  name?: string;
  description?: string;
  currency?: string;
  price_monthly?: number;
  /** Per-currency prices. The default row is the catalog price. */
  prices?: ProjectPlanPrice[] | null;
  quotas?: unknown;
  provider_products?: unknown;
  system_generated?: boolean;
}

export interface PartnerProjectRate {
  partner_id?: string;
  project_id?: string;
  organization_id?: string;
  commission_percent?: number;
  active?: boolean;
}

export interface CreatePartnerParams {
  /** Required. Channel partners are keyed by this Google/contact email. */
  email: string;
  /** Optional. Defaults to email when Google (or the caller) omits a name. */
  name?: string;
  phone?: string;
  avatarUrl?: string;
  status?: string;
  /** Optional partner share 0–100. Defaults to 0. */
  commissionPercent?: number;
}

export interface UpdatePartnerParams {
  name?: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  status?: string;
  commissionPercent?: number;
}

export interface ClientConfig {
  baseURL: string;
  /** REST base (e.g. http://host:5050/system); derived from baseURL when omitted */
  restBaseURL?: string;
  /** System access token (`apt_…`) or project API key (`ak_…`). Prefer `accessToken` for automation. */
  apiKey?: string;
  /** Alias for system automation token (`apt_…`) → `Authorization: Bearer`. */
  accessToken?: string;
  /** Staff session token for `/secured/*` routes (`Authorization: Bearer`). */
  bearerToken?: string;
  /**
   * Console session cookies (`userToken=…; accessToken=…`).
   * Omits `X-Use-Cookies: false` so the engine can switch project via `X-Apito-Project-Id`.
   */
  sessionCookie?: string;
  timeout?: number;
  httpClient?: any;
  /** Default project scope sent as `X-Apito-Project-Id`. */
  projectId?: string;
  tenantId?: string;
}

export interface RequestOptions {
  headers?: Record<string, string>;
  timeout?: number;
  /** Per-request project scope sent as `X-Apito-Project-Id`. */
  projectId?: string;
  tenantId?: string;
}

export interface SearchOptions {
  limit?: number;
  page?: number;
  offset?: number;
  where?: Record<string, any>;
  search?: string;
  sort?: Record<string, 1 | -1>;
}

export interface ConnectionOptions {
  model: string;
  filter?: SearchOptions;
}

// Plugin interface matching the Go SDK
export interface InjectedDBOperationInterface {
  executeGraphQL(
    query: string,
    variables?: Record<string, any>,
    options?: { projectId?: string; tenantId?: string }
  ): Promise<GraphQLResponse>;
  /** @param token Legacy; ignored. Auth uses client API key. */
  generateTenantToken(tenantId: string, duration?: string, role?: string): Promise<string>;
  loginUser(params: LoginUserParams): Promise<LoginUserResponse>;
	googleOAuthState(projectId: string): Promise<GoogleOAuthStateResponse>;
  oauthState(projectId: string, provider: string): Promise<GoogleOAuthStateResponse>;
  searchUsers(
    projectId: string,
    limit?: number,
    offset?: number,
    tenantId?: string,
    q?: string
  ): Promise<UsersResponse>;
  searchTenantsByDomain(
    projectId: string,
    domain: string,
    options?: TenantCatalogPartnerOptions
  ): Promise<TenantByDomainResponse>;
  searchTenants(
    projectId: string,
    limit?: number,
    offset?: number,
    q?: string,
    status?: string,
    options?: SearchTenantsOptions
  ): Promise<SearchTenantsResponse>;
  getTenant(
    projectId: string,
    tenantId: string,
    status?: string,
    options?: TenantCatalogPartnerOptions
  ): Promise<TenantCatalogSearchRow | null>;
  getTenants(options?: TenantCatalogPartnerOptions): Promise<GetTenantsResponse>;
  createTenant(params: CreateTenantParams): Promise<TenantCatalogSearchRow>;
  updateTenant(tenantId: string, params: UpdateTenantParams): Promise<TenantCatalogSearchRow>;
  deleteTenant(tenantId: string): Promise<boolean>;
  /** Restore a soft-deleted catalog tenant (status=active). Content and owner stay. */
  restoreTenant(tenantId: string): Promise<boolean>;
  /** Public GraphQL: requires app-user JWT against secured/public endpoint. */
  myTenant(): Promise<MyTenant>;
  /** Public GraphQL: role ∩ plan ceiling for app-user JWT. */
  myEffectivePermissions(): Promise<import('./access/permissions.types').EffectivePermissionsSnapshot>;
  createTenantSubscription(params: CreateTenantSubscriptionParams): Promise<ProjectTenantSubscription>;
  updateTenantSubscription(params: UpdateTenantSubscriptionParams): Promise<ProjectTenantSubscription>;
  createTenantInvoice(params: CreateTenantInvoiceParams): Promise<ProjectTenantInvoice>;
  listTenantSubscribers(params?: {
    payingOnly?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<ListTenantSubscribersResponse>;
  listTenantInvoices(params?: {
    subscriptionId?: string;
    limit?: number;
    offset?: number;
  }): Promise<ListTenantInvoicesResponse>;
  getProjectPaymentProviders(): Promise<ProjectPaymentProviders>;
  searchPartners(params?: { q?: string; limit?: number; offset?: number }): Promise<SearchPartnersResponse>;
  createPartner(params: CreatePartnerParams): Promise<ProPartner>;
  updatePartner(id: string, params: UpdatePartnerParams): Promise<ProPartner>;
  createUser(projectId: string, params: CreateUserParams): Promise<User>;
  updateUser(userId: string, params: UpdateUserParams): Promise<User>;
  resetUserPassword(userId: string, password: string): Promise<boolean>;
  deleteUser(userId: string): Promise<boolean>;
  uploadFile(params: UploadFileParams): Promise<File>;
  listFiles(fileType?: string, limit?: number, offset?: number): Promise<FilesListResponse>;
  deleteFiles(ids: string[]): Promise<DeleteFilesResponse>;
  getSingleResource(model: string, id: string, singlePageData?: boolean): Promise<DefaultDocumentStructure>;
  searchResources(model: string, filter?: Record<string, any>, aggregate?: boolean): Promise<SearchResult>;
  getRelationDocuments(id: string, connection: Record<string, any>): Promise<SearchResult>;
  createNewResource(request: CreateAndUpdateRequest): Promise<DefaultDocumentStructure>;
  updateResource(request: CreateAndUpdateRequest): Promise<DefaultDocumentStructure>;
  deleteResource(model: string, id: string): Promise<void>;
  debug(stage: string, ...data: any[]): Promise<any>;
}

// Typed operations interface
export interface TypedOperations {
  getSingleResourceTyped<T>(model: string, id: string, singlePageData?: boolean): Promise<TypedDocumentStructure<T>>;
  searchResourcesTyped<T>(model: string, filter?: Record<string, any>, aggregate?: boolean): Promise<TypedSearchResult<T>>;
  getRelationDocumentsTyped<T>(id: string, connection: Record<string, any>): Promise<TypedSearchResult<T>>;
  createNewResourceTyped<T>(request: CreateAndUpdateRequest): Promise<TypedDocumentStructure<T>>;
  updateResourceTyped<T>(request: CreateAndUpdateRequest): Promise<TypedDocumentStructure<T>>;
}

// Error classes
export class ApitoError extends Error {
  constructor(
    message: string,
    public code?: string,
    public statusCode?: number,
    public details?: any
  ) {
    super(message);
    this.name = 'ApitoError';
  }
}

export class GraphQLError extends ApitoError {
  constructor(
    message: string,
    public graphQLErrors: GraphQLError[],
    public response?: any
  ) {
    super(message, 'GRAPHQL_ERROR');
    this.name = 'GraphQLError';
  }

  get partialData(): any {
    return this.response?.data;
  }
}

export class ValidationError extends ApitoError {
  constructor(message: string, public field?: string) {
    super(message, 'VALIDATION_ERROR');
    this.name = 'ValidationError';
  }
}
