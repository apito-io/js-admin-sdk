import axios, { AxiosInstance } from 'axios';
import {
  ClientConfig,
  DefaultDocumentStructure,
  SearchResult,
  TypedDocumentStructure,
  TypedSearchResult,
  CreateAndUpdateRequest,
  GraphQLResponse,
  GraphQLError as SDKGraphQLError,
  ApitoError,
  ValidationError,
  InjectedDBOperationInterface,
  LoginUserResponse,
  User,
  UsersResponse,
  TenantByDomainResponse,
  TenantCatalogSearchRow,
  TenantCatalogListItem,
  TenantCatalogPartnerOptions,
  SearchTenantsOptions,
  PluginFieldFilter,
  GetTenantsResponse,
  SearchTenantsResponse,
  PluginStatus,
  ProjectPlan,
  CreateTenantParams,
  UpdateTenantParams,
  MyTenant,
  LoginUserParams,
  CreateUserParams,
  UpdateUserParams,
  GoogleOAuthStateResponse,
  ClientRuntime,
  File,
  FilesListResponse,
  UploadFileParams,
  DeleteFilesResponse,
  ProjectTenantSubscription,
  ProjectTenantInvoice,
  ProjectPaymentProviders,
  PaymentTransaction,
  BeginHostedPaymentParams,
  BeginTenantHostedPaymentParams,
  SubmitCustomPaymentParams,
  UpdateProjectPaymentProvidersParams,
  ListTenantSubscribersResponse,
  ListTenantInvoicesResponse,
  ListTenantSubscribersParams,
  ListTenantInvoicesParams,
  CreateTenantSubscriptionParams,
  UpdateTenantSubscriptionParams,
  CreateTenantInvoiceParams,
  VerifyProjectPaymentParams,
  CancelTenantSubscriptionParams,
  CancelTenantSubscriptionGraphQLParams,
  ProPartner,
  PartnerProjectRate,
  InvoiceProfile,
  SearchPartnersResponse,
  CreatePartnerParams,
  UpdatePartnerParams,
} from './types';
import {
  FILES_DELETE_PATH,
  FILES_LIST_PATH,
  FILES_UPLOAD_PATH,
} from './filesPaths';
import { MY_EFFECTIVE_PERMISSIONS_QUERY } from './access/permissions.types';
import { PartnerProgramClient } from './partnerProgram';
import type { EffectivePermissionsSnapshot } from './access/permissions.types';

/** GraphQL `PluginFieldFilter` input, or undefined when the filter is empty. */
function pluginFieldVariable(
  f: PluginFieldFilter | undefined
): { plugin: string; key: string; value?: string } | undefined {
  const plugin = (f?.plugin ?? '').trim();
  const key = (f?.key ?? '').trim();
  if (!plugin || !key) return undefined;
  const value = (f?.value ?? '').trim();
  return value ? { plugin, key, value } : { plugin, key };
}

function deriveRestBaseURL(graphqlURL: string): string {
  const u = graphqlURL.trim().replace(/\/$/, '');
  if (u.endsWith('/graphql')) {
    const base = u.slice(0, -'/graphql'.length);
    // Project file REST lives on /secured even when GraphQL uses /system/graphql.
    if (base.endsWith('/system')) {
      return `${base.slice(0, -'/system'.length)}/secured`;
    }
    return base;
  }
  return u;
}

/** Engine origin without `/system/graphql` or `/secured/graphql` (project-payment REST). */
/** Query values for a plugin route; undefined, null and '' are left out. */
export type PluginQuery = Record<string, string | number | boolean | undefined | null>;

/** A plugin's REST routes; see `ApitoClient.plugin()`. */
export interface PluginRestClient {
  get<T = unknown>(path: string, query?: PluginQuery): Promise<T>;
  post<T = unknown>(path: string, body?: Record<string, unknown>): Promise<T>;
}

export function deriveSystemAPIBaseURL(graphqlURL: string): string {
  let u = graphqlURL.trim().replace(/\/$/, '');
  u = u.replace(/\/system\/graphql$/, '').replace(/\/secured\/graphql$/, '');
  return u.replace(/\/$/, '');
}

export function parsePaymentTransaction(raw: unknown): PaymentTransaction {
  const json =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const nested = json.transaction;
  const row =
    nested && typeof nested === 'object'
      ? (nested as Record<string, unknown>)
      : json;
  const id = String(row.id ?? json.transaction_id ?? row.transaction_id ?? '').trim();
  if (!id) {
    throw new ValidationError('checkout returned no transaction');
  }
  const redirect = json.redirect_url ?? row.redirect_url;
  const checkout = json.checkout_url ?? row.checkout_url;
  return {
    transaction_id: id,
    status: String(row.status ?? json.status ?? ''),
    redirect_url: typeof redirect === 'string' && redirect ? redirect : undefined,
    ...(typeof checkout === 'string' && checkout ? { checkout_url: checkout } : {}),
  };
}

/**
 * Apito SDK Client - JavaScript implementation matching the Go SDK
 */
export class ApitoClient implements InjectedDBOperationInterface {
  private httpClient: AxiosInstance;
  private baseURL: string;
  private restBaseURL: string;
  private apiKey: string;
  private bearerToken?: string;
  private sessionCookie?: string;
  private projectId?: string;
  private tenantId?: string;

  constructor(config: ClientConfig) {
    this.baseURL = config.baseURL;
    this.restBaseURL =
      (config.restBaseURL ?? '').trim() || deriveRestBaseURL(config.baseURL);
    this.apiKey = (config.accessToken ?? config.apiKey ?? '').trim();
    this.bearerToken = config.bearerToken?.trim() || undefined;
    this.sessionCookie = config.sessionCookie?.trim() || undefined;
    this.projectId = config.projectId?.trim() || undefined;
    this.tenantId = config.tenantId?.trim() || undefined;

    if (!this.bearerToken && !this.apiKey && !this.sessionCookie) {
      throw new Error(
        'ClientConfig requires accessToken, apiKey, bearerToken, or sessionCookie'
      );
    }
    if (/^(cli-|sdk-|mcp-)/.test(this.apiKey)) {
      throw new Error(
        'TOKEN_FORMAT_RETIRED: cli-/sdk-/mcp- prefixed keys are no longer accepted. ' +
          'Generate a unified apt_ access token in Console → Access Token and pass it as `accessToken`.'
      );
    }

    const defaultHeaders: Record<string, string> = {
      'Content-Type': 'application/json',
      ...this.authHeaders({}),
    };

    // Create axios instance with default configuration
    this.httpClient = axios.create({
      timeout: config.timeout || 30000,
      headers: defaultHeaders,
      ...config.httpClient,
    });
  }

  /**
   * Execute an arbitrary GraphQL query or mutation against the Apito admin (system) endpoint.
   * Use for plugin-registered operations (e.g. processLedger, plg_closeOrder) when not wrapped by dedicated SDK methods.
   */
  async executeGraphQL(
    query: string,
    variables?: Record<string, any>,
    options?: { projectId?: string; tenantId?: string }
  ): Promise<GraphQLResponse> {
    try {
      const payload = {
        query,
        variables: variables || {},
      };

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        ...this.authHeaders(options),
      };

      const response = await this.httpClient.post<GraphQLResponse>(
        this.baseURL,
        payload,
        { headers }
      );

      if (response.data.errors && response.data.errors.length > 0) {
        throw new SDKGraphQLError(
          'GraphQL query failed',
          response.data.errors,
          response.data
        );
      }

      return response.data;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const status = error.response?.status;
        const bodyMessage = error.response?.data?.message;
        const text =
          typeof bodyMessage === 'string' && bodyMessage.trim()
            ? bodyMessage
            : status === 401 || status === 403
              ? 'Token expired. Please login again.'
              : error.message;
        throw new ApitoError(text, 'HTTP_ERROR', status, error.response?.data);
      }
      throw error;
    }
  }

  private partnerProgramClient?: PartnerProgramClient;

  /** Partner Program v4 in the engine (commission, payouts, change requests, targets). Leads and zones: `plugin('/partner')`. */
  get partnerProgram(): PartnerProgramClient {
    if (!this.partnerProgramClient) {
      this.partnerProgramClient = new PartnerProgramClient(
        (query, variables, options) => this.executeGraphQL(query, variables, options),
        (operation) => this.assertOperatorCredential(operation)
      );
    }
    return this.partnerProgramClient;
  }

  /**
   * REST routes of an installed plugin, with this client's credentials and project.
   * The engine serves a system plugin at `{origin}/plugin<route>` and a project plugin at
   * `{origin}/plugin/<plugin id><route>`: pass that part as `prefix`, e.g.
   * `client.plugin('/partner').get('/leads', { partner_id })` or
   * `client.plugin('/hc-webhook-plugin').post('/endpoints', {...})`.
   * The engine checks the route's capability. A failing call throws `ApitoError` with the
   * HTTP status (`statusCode`) and the plugin's message; 404 means the plugin or route is missing.
   */
  plugin(prefix = '', options?: { projectId?: string; tenantId?: string }): PluginRestClient {
    const base = prefix ? `/${prefix.replace(/^\/+|\/+$/g, '')}` : '';
    const full = (path: string) => `${base}${path.startsWith('/') ? path : `/${path}`}`;
    return {
      get: <T = unknown>(path: string, query?: PluginQuery) =>
        this.executePluginREST<T>('GET', full(path), { query, ...options }),
      post: <T = unknown>(path: string, body?: Record<string, unknown>) =>
        this.executePluginREST<T>('POST', full(path), { jsonBody: body ?? {}, ...options }),
    };
  }

  private assertOperatorCredential(operation: string): void {
    const credential = (this.bearerToken || this.apiKey || '').trim();
    if (this.sessionCookie || credential.startsWith('apt_')) {
      return;
    }
    throw new ValidationError(
      `OPERATOR_CREDENTIAL_REQUIRED: ${operation} requires an apt_ operator token or console session`
    );
  }

  /** Project-payment REST is for the signed-in app user and for operators. Bootstrap `ak_` keys are rejected. */
  private assertProjectPaymentCredential(operation: string): void {
    const credential = (this.bearerToken || this.apiKey || '').trim();
    if (this.sessionCookie) return;
    if (credential && !credential.startsWith('ak_')) return;
    throw new ValidationError(
      `OPERATOR_CREDENTIAL_REQUIRED: ${operation} requires an app-user session or an apt_ operator token`
    );
  }

  /**
   * Generate a tenant-scoped API key. Matches engine `generateTenantToken`: `tenant_id`, `duration`, optional `role`.
   * Auth uses the client's `accessToken`/`apiKey` (unified `apt_` tokens send `Authorization: Bearer`; legacy project keys send `X-Apito-Key`).
   * Not available on Cloudflare Workers v1 (`tenant management is not available on Cloudflare Workers v1`).
   *
   * @param tenantId Catalog tenant id (`tenant_id` in the mutation).
   * @param duration Expiry calendar day `YYYY-MM-DD`. If omitted/empty, defaults to one year ahead in UTC.
   * @param role Optional token role; if omitted/empty, the engine defaults to `admin`.
   */
  async generateTenantToken(
    tenantId: string,
    duration?: string,
    role?: string
  ): Promise<string> {
    this.assertOperatorCredential('generateTenantToken');
    let dur = (duration ?? '').trim();
    if (!dur) {
      const d = new Date();
      dur = `${d.getUTCFullYear() + 1}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
        d.getUTCDate()
      ).padStart(2, '0')}`;
    }

    const query = `
      mutation GenerateTenantToken($tenantId: String!, $duration: String!, $role: String) {
        generateTenantToken(tenant_id: $tenantId, duration: $duration, role: $role) {
          token
        }
      }
    `;

    const variables: Record<string, any> = {
      tenantId,
      duration: dur,
      role: role !== undefined && role.trim() !== '' ? role.trim() : null,
    };
    const response = await this.executeGraphQL(query, variables, { tenantId });

    const data = response.data?.generateTenantToken;
    if (!data?.token) {
      throw new ValidationError('Invalid response format for tenant token');
    }

    return data.token;
  }

  private authHeaders(options?: {
    projectId?: string;
    tenantId?: string;
  }): Record<string, string> {
    const headers: Record<string, string> = {};
    if (this.sessionCookie) {
      headers.Cookie = this.sessionCookie;
    } else if (this.bearerToken) {
      // App-user JWT on /system/graphql: without X-Use-Cookies: false the
      // engine takes the console cookie path → "invalid Cookie header. Reload the page".
      headers.Authorization = `Bearer ${this.bearerToken}`;
      headers['X-Use-Cookies'] = 'false';
    } else if (this.apiKey.startsWith('apt_')) {
      // Unified access token: Authorization: Bearer only. X-Use-Cookies: false
      // tells the engine this is a headless API call (no browser session
      // cookies). Hard cut — no compatibility X-Apito-Key fallback.
      headers.Authorization = `Bearer ${this.apiKey}`;
      headers['X-Use-Cookies'] = 'false';
    } else {
      headers['X-Apito-Key'] = this.apiKey;
    }
    const pid = options?.projectId?.trim() || this.projectId;
    if (pid) {
      headers['X-Apito-Project-Id'] = pid;
    }
    const tid = options?.tenantId?.trim() || this.tenantId;
    if (tid) {
      headers['X-Apito-Tenant-ID'] = tid;
    }
    return headers;
  }

  private async executeREST<T>(
    method: 'GET' | 'POST',
    path: string,
    options?: {
      query?: Record<string, string | number | undefined>;
      jsonBody?: Record<string, unknown>;
      formData?: FormData;
      allowFailure?: boolean;
      projectId?: string;
      tenantId?: string;
    }
  ): Promise<T> {
    const url = new URL(`${this.restBaseURL.replace(/\/$/, '')}${path}`);
    if (options?.query) {
      for (const [k, v] of Object.entries(options.query)) {
        if (v !== undefined && v !== '') {
          url.searchParams.set(k, String(v));
        }
      }
    }
    const headers: Record<string, string | boolean> = {
      ...this.authHeaders(options),
    };
    let data: FormData | Record<string, unknown> | undefined;
    if (options?.formData) {
      data = options.formData;
      // Instance default is application/json; that prevents Echo from parsing multipart.
      headers['Content-Type'] = false;
    } else if (options?.jsonBody) {
      headers['Content-Type'] = 'application/json';
      data = options.jsonBody;
    }
    try {
      const response = await this.httpClient.request({
        method,
        url: url.toString(),
        headers: headers as Record<string, string>,
        data,
        maxBodyLength: Infinity,
        maxContentLength: Infinity,
      });
      const body = response.data as Record<string, unknown>;
      if (body.success === false && !options?.allowFailure) {
        throw new ValidationError(String(body.message ?? 'request failed'));
      }
      return body as T;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const data = error.response?.data as {
          message?: unknown;
          error?: unknown;
        };
        const msg =
          typeof data?.message === 'string'
            ? data.message
            : typeof data?.error === 'string'
              ? data.error
              : error.message;
        throw new ApitoError(
          msg,
          'HTTP_ERROR',
          error.response?.status,
          error.response?.data
        );
      }
      throw error;
    }
  }

  /**
   * Project user login (system GraphQL `loginUser`). Password path: pass `password` and `email` or `phone` per project Authentication settings. Google OAuth path: `authMethod: 'google'` with `code` and `state` from the redirect; call `googleOAuthState(projectId)` before opening Google to obtain `state`. Native Facebook uses `authMethod: 'facebook_access_token'` with `accessToken`. Google/Facebook paths may auto-link a verified email to an existing user; handle engine errors `google email not verified`, `google account already linked to another user`, `multiple users matched this email`. On Cloudflare Workers v1, Google paths are unavailable; password login is supported.
   */
  async loginUser(params: LoginUserParams): Promise<LoginUserResponse> {
    const authMethod =
      (params.authMethod ?? 'general').trim().toLowerCase() || 'general';
    const variables: Record<string, any> = {
      project_id: params.projectId,
    };
    const tenantId = (params.tenantId ?? '').trim();
    if (tenantId) {
      variables.tenant_id = tenantId;
    }

    if (authMethod === 'google') {
      variables.auth_method = 'google';
      const code = (params.code ?? '').trim();
      const state = (params.state ?? '').trim();
      if (!code || !state) {
        throw new ValidationError(
          'code and state are required for Google login'
        );
      }
      variables.code = code;
      variables.state = state;
    } else if (
      authMethod === 'facebook' ||
      authMethod === 'github' ||
      authMethod === 'x' ||
      authMethod === 'linkedin'
    ) {
      variables.auth_method = authMethod;
      const code = (params.code ?? '').trim();
      const state = (params.state ?? '').trim();
      if (!code || !state) {
        throw new ValidationError(
          `code and state are required for ${authMethod} login`
        );
      }
      variables.code = code;
      variables.state = state;
    } else if (authMethod === 'google_id_token') {
      variables.auth_method = 'google_id_token';
      const idToken = (params.idToken ?? '').trim();
      if (!idToken) {
        throw new ValidationError(
          'id_token is required for google_id_token login'
        );
      }
      variables.id_token = idToken;
    } else if (authMethod === 'facebook_access_token') {
      variables.auth_method = 'facebook_access_token';
      const accessToken = (params.accessToken ?? '').trim();
      if (!accessToken) {
        throw new ValidationError(
          'access_token is required for Facebook token login'
        );
      }
      variables.access_token = accessToken;
    } else {
      const password = (params.password ?? '').trim();
      if (!password) {
        throw new ValidationError('password is required');
      }
      variables.password = password;
      const email = (params.email ?? '').trim();
      const phone = (params.phone ?? '').trim();
      if (!email && !phone) {
        throw new ValidationError('email or phone is required');
      }
      if (email) variables.email = email;
      if (phone) variables.phone = phone;
    }

    const query = `
      query LoginUser($project_id: String!, $tenant_id: String, $password: String, $auth_method: String, $email: String, $phone: String, $code: String, $state: String, $id_token: String, $access_token: String) {
        loginUser(project_id: $project_id, tenant_id: $tenant_id, password: $password, auth_method: $auth_method, email: $email, phone: $phone, code: $code, state: $state, id_token: $id_token, access_token: $access_token) {
          token
          user {
            id
            email
            phone
            role
            provider
            tenant_id
            status
            created_at
            updated_at
          }
        }
      }
    `;
    const response = await this.executeGraphQL(query, variables, {
      projectId: params.projectId,
      tenantId,
    });
    const raw = response.data?.loginUser;
    if (!raw?.token) {
      throw new ValidationError('Invalid response format for loginUser');
    }
    return {
      token: raw.token as string,
      user: raw.user as User | undefined,
    };
  }

  /**
   * Signed OAuth state for provider login (system query `oauthState`).
   * Prefer this for facebook/github/x/linkedin; `googleOAuthState` remains a Google-only alias.
   */
  async oauthState(
    projectId: string,
    provider: string
  ): Promise<GoogleOAuthStateResponse> {
    const query = `
      query OAuthState($project_id: String!, $provider: String!) {
        oauthState(project_id: $project_id, provider: $provider) {
          state
        }
      }
    `;
    const variables = { project_id: projectId, provider };
    const response = await this.executeGraphQL(query, variables, { projectId });
    const raw = response.data?.oauthState;
    const state = typeof raw?.state === 'string' ? raw.state.trim() : '';
    if (!state) {
      throw new ValidationError('Invalid response format for oauthState');
    }
    return { state };
  }

  /**
   * Signed OAuth state for Google login (system query `googleOAuthState`). Use in the authorize URL together with project `google_client_id` and the configured redirect URI.
   */
  async googleOAuthState(projectId: string): Promise<GoogleOAuthStateResponse> {
    const query = `
      query GoogleOAuthState($project_id: String!) {
        googleOAuthState(project_id: $project_id) {
          state
        }
      }
    `;
    const variables = { project_id: projectId };
    const response = await this.executeGraphQL(query, variables, { projectId });
    const raw = response.data?.googleOAuthState;
    const state = typeof raw?.state === 'string' ? raw.state.trim() : '';
    if (!state) {
      throw new ValidationError('Invalid response format for googleOAuthState');
    }
    return { state };
  }

  /**
   * Pre-login project runtime for one platform. Posts `clientRuntime` only.
   * Extras are one-key objects, for example `[{ "min_corridor_m": "50" }]`.
   */
  async fetchClientRuntime(platform: string): Promise<ClientRuntime> {
    const query = `
      query ClientRuntime($platform: String!) {
        clientRuntime(platform: $platform) {
          platform
          min_version_name
          min_build_number
          force_update
          store_url
          message_en
          message_bn
          maintenance
          maintenance_hours
          extras
        }
      }
    `;
    const response = await this.executeGraphQL(query, { platform });
    const raw = response.data?.clientRuntime;
    if (!raw || typeof raw !== 'object') {
      throw new ValidationError('Invalid response format for clientRuntime');
    }
    const extras = Array.isArray(raw.extras)
      ? raw.extras.filter((item): item is Record<string, string> => !!item && typeof item === 'object')
      : [];
    return {
      platform: String(raw.platform ?? platform),
      min_version_name: String(raw.min_version_name ?? '0.0.0'),
      min_build_number: Number(raw.min_build_number ?? 0) || 0,
      force_update: raw.force_update === true,
      store_url: String(raw.store_url ?? ''),
      message_en: String(raw.message_en ?? ''),
      message_bn: String(raw.message_bn ?? ''),
      maintenance: raw.maintenance === true,
      maintenance_hours: Number(raw.maintenance_hours ?? 0) || 0,
      extras,
    };
  }

  /**
   * Search project end-users. On pro SaaS, pass `tenantId` to scope the list to one catalog tenant.
   * Optional `q` filters email, username, phone, or id (case-insensitive contains).
   */
  async searchUsers(
    projectId: string,
    limit?: number,
    offset?: number,
    tenantId?: string,
    q?: string
  ): Promise<UsersResponse> {
    this.assertOperatorCredential('searchUsers');
    const query = `
      query SearchUsers($project_id: String!, $limit: Int, $offset: Int, $tenant_id: String, $q: String) {
        searchUsers(project_id: $project_id, limit: $limit, offset: $offset, tenant_id: $tenant_id, q: $q) {
          count
          users {
            id
            email
            phone
            username
            role
            provider
            tenant_id
            status
            created_at
            updated_at
          }
        }
      }
    `;
    const variables: Record<string, any> = { project_id: projectId };
    if (limit !== undefined) variables.limit = limit;
    if (offset !== undefined) variables.offset = offset;
    const tid = (tenantId ?? '').trim();
    if (tid) variables.tenant_id = tid;
    const needle = (q ?? '').trim();
    if (needle) variables.q = needle;
    const response = await this.executeGraphQL(query, variables, {
      projectId,
      tenantId: tid,
    });
    const raw = response.data?.searchUsers;
    if (!raw) {
      throw new ValidationError('Invalid response format for searchUsers');
    }
    let count = 0;
    if (typeof raw.count === 'number') {
      count = raw.count;
    }
    const users = (raw.users ?? []) as User[];
    return { users, count };
  }

  /**
   * Resolve the single SaaS catalog tenant for an exact domain match in the project (`tenant` null if none).
   * Client apps omit `includePartner`. Console admin pass `{ includePartner: true }`.
   */
  async searchTenantsByDomain(
    projectId: string,
    domain: string,
    options?: TenantCatalogPartnerOptions
  ): Promise<TenantByDomainResponse> {
    const includePartner = Boolean(options?.includePartner);
    const query = `
      query SearchTenantsByDomain($project_id: String!, $domain: String!) {
        searchTenantsByDomain(project_id: $project_id, domain: $domain) {
          tenant {
            id
            name
            status
            domain
            plan_tier
            ${includePartner ? 'partner_id' : ''}
            data
          }
        }
      }
    `;
    const variables: Record<string, any> = {
      project_id: projectId,
      domain,
    };
    const response = await this.executeGraphQL(query, variables, { projectId });
    const raw = response.data?.searchTenantsByDomain;
    if (!raw) {
      throw new ValidationError(
        'Invalid response format for searchTenantsByDomain'
      );
    }
    const tenant = (raw.tenant ?? null) as TenantCatalogSearchRow | null;
    return { tenant };
  }

  /**
   * Search SaaS catalog tenants with optional text filter, status filter, and pagination (system GraphQL only).
   * status: active (default), deleted, or all.
   * Client apps omit `includePartner`. Console admin pass `{ includePartner: true }`.
   */
  async searchTenants(
    projectId: string,
    limit?: number,
    offset?: number,
    q?: string,
    status?: string,
    options?: SearchTenantsOptions
  ): Promise<SearchTenantsResponse> {
    this.assertOperatorCredential('searchTenants');
    const includePartner = Boolean(options?.includePartner);
    const query = `
      query SearchTenants($project_id: String!, $limit: Int, $offset: Int, $q: String, $status: String, $plugin_field: PluginFieldFilter) {
        searchTenants(project_id: $project_id, limit: $limit, offset: $offset, q: $q, status: $status, plugin_field: $plugin_field) {
          count
          tenants {
            id
            name
            status
            domain
            plan_tier
            subscription_discount
            ${includePartner ? 'partner_id' : ''}
            suspended_at
            suspension_reason
            plugin_fields
            icon
            data
            created_at
          }
        }
      }
    `;
    const variables: Record<string, any> = { project_id: projectId };
    const pluginField = pluginFieldVariable(options?.pluginField);
    if (pluginField) variables.plugin_field = pluginField;
    if (limit !== undefined) variables.limit = limit;
    if (offset !== undefined) variables.offset = offset;
    const needle = (q ?? '').trim();
    if (needle) variables.q = needle;
    const statusFilter = (status ?? '').trim();
    if (statusFilter) variables.status = statusFilter;
    const response = await this.executeGraphQL(query, variables, { projectId });
    const raw = response.data?.searchTenants;
    if (!raw) {
      throw new ValidationError('Invalid response format for searchTenants');
    }
    let count = 0;
    if (typeof raw.count === 'number') {
      count = raw.count;
    }
    const tenants = (raw.tenants ?? []) as TenantCatalogSearchRow[];
    return { tenants, count };
  }

  /**
   * Load one SaaS catalog tenant by exact id (system GraphQL only).
   * Uses `searchTenants` with `q` = tenant id and returns only an exact id match.
   */
  async getTenant(
    projectId: string,
    tenantId: string,
    status?: string,
    options?: TenantCatalogPartnerOptions
  ): Promise<TenantCatalogSearchRow | null> {
    const pid = (projectId ?? '').trim();
    const tid = (tenantId ?? '').trim();
    if (!pid) {
      throw new ValidationError('projectId is required');
    }
    if (!tid) {
      throw new ValidationError('tenantId is required');
    }
    const { tenants } = await this.searchTenants(
      pid,
      5,
      0,
      tid,
      status ?? 'active',
      options
    );
    if (!Array.isArray(tenants)) {
      return null;
    }
    return tenants.find((row) => row?.id?.trim() === tid) ?? null;
  }

  /** List SaaS catalog tenants for the authenticated project (system GraphQL only). */
  async getTenants(
    options?: TenantCatalogPartnerOptions
  ): Promise<GetTenantsResponse> {
    this.assertOperatorCredential('getTenants');
    const includePartner = Boolean(options?.includePartner);
    const query = `
      query GetTenants {
        getTenants {
          tenants {
            id
            name
            domain
            plan_tier
            ${includePartner ? 'partner_id' : ''}
            icon
            data
          }
        }
      }
    `;
    const response = await this.executeGraphQL(query, {});
    const raw = response.data?.getTenants;
    if (!raw) {
      throw new ValidationError('Invalid response format for getTenants');
    }
    const tenants = (raw.tenants ?? []) as TenantCatalogListItem[];
    return { tenants };
  }

  /** Provision a SaaS catalog tenant (system GraphQL only). */
  async createTenant(
    params: CreateTenantParams
  ): Promise<TenantCatalogSearchRow> {
    this.assertOperatorCredential('createTenant');
    const name = (params.name ?? '').trim();
    if (!name) {
      throw new ValidationError('name is required');
    }
    const partnerId = (params.partnerId ?? '').trim();
    const includePartner = Boolean(partnerId);
    const query = includePartner
      ? `
      mutation CreateTenant($name: String!, $data: String, $domain: String, $plan_tier: String, $partner_id: String, $plugin_fields: JSON) {
        createTenant(name: $name, data: $data, domain: $domain, plan_tier: $plan_tier, partner_id: $partner_id, plugin_fields: $plugin_fields) {
          id
          name
          status
          domain
          plan_tier
          partner_id
          plugin_fields
          data
        }
      }
    `
      : `
      mutation CreateTenant($name: String!, $data: String, $domain: String, $plan_tier: String, $plugin_fields: JSON) {
        createTenant(name: $name, data: $data, domain: $domain, plan_tier: $plan_tier, plugin_fields: $plugin_fields) {
          id
          name
          status
          domain
          plan_tier
          plugin_fields
          data
        }
      }
    `;
    const variables: Record<string, any> = { name };
    const data = (params.data ?? '').trim();
    if (data) variables.data = data;
    const domain = (params.domain ?? '').trim();
    if (domain) variables.domain = domain;
    const planTier = (params.planTier ?? '').trim();
    if (planTier) variables.plan_tier = planTier;
    if (includePartner) variables.partner_id = partnerId;
    if (params.pluginFields !== undefined) variables.plugin_fields = params.pluginFields;
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.createTenant as
      TenantCatalogSearchRow | undefined;
    if (!row?.id) {
      throw new ValidationError('Invalid response format for createTenant');
    }
    return row;
  }

  /** Update catalog tenant name/data/domain (not plan_tier — ledger-driven). */
  async updateTenant(
    tenantId: string,
    params: UpdateTenantParams
  ): Promise<TenantCatalogSearchRow> {
    this.assertOperatorCredential('updateTenant');
    const tid = (tenantId ?? '').trim();
    if (!tid) {
      throw new ValidationError('tenantId is required');
    }
    if (params.planTier !== undefined) {
      throw new ValidationError(
        'planTier cannot be set via updateTenant; use createTenantSubscription / cancelTenantSubscription or Play verify'
      );
    }
    if (
      params.subscriptionDiscount !== undefined &&
      (!Number.isFinite(params.subscriptionDiscount) || params.subscriptionDiscount < 0)
    ) {
      throw new ValidationError('subscriptionDiscount must be >= 0');
    }
    if (
      params.name === undefined &&
      params.data === undefined &&
      params.domain === undefined &&
      params.partnerId === undefined &&
      params.subscriptionDiscount === undefined &&
      params.pluginFields === undefined
    ) {
      throw new ValidationError('at least one field must be provided');
    }
    const includePartner = params.partnerId !== undefined;
    const includeDiscount = params.subscriptionDiscount !== undefined;
    const discountArg = includeDiscount ? ', $subscription_discount: Float' : '';
    const discountField = includeDiscount ? ', subscription_discount: $subscription_discount' : '';
    const discountSelect = includeDiscount ? '\n          subscription_discount' : '';
    const partnerArg = includePartner ? ', $partner_id: String' : '';
    const partnerField = includePartner ? ', partner_id: $partner_id' : '';
    const partnerSelect = includePartner ? '\n          partner_id' : '';
    const query = `
      mutation UpdateTenant($tenant_id: String!, $name: String, $data: String, $domain: String, $plugin_fields: JSON${partnerArg}${discountArg}) {
        updateTenant(tenant_id: $tenant_id, name: $name, data: $data, domain: $domain, plugin_fields: $plugin_fields${partnerField}${discountField}) {
          id
          name
          status
          domain
          plan_tier${partnerSelect}${discountSelect}
          plugin_fields
          data
        }
      }
    `;
    const variables: Record<string, any> = { tenant_id: tid };
    if (params.name !== undefined) variables.name = params.name;
    if (params.data !== undefined) variables.data = params.data;
    if (params.domain !== undefined) variables.domain = params.domain;
    if (includePartner) variables.partner_id = params.partnerId;
    if (includeDiscount) variables.subscription_discount = params.subscriptionDiscount;
    if (params.pluginFields !== undefined) variables.plugin_fields = params.pluginFields;
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.updateTenant as
      TenantCatalogSearchRow | undefined;
    if (!row?.id) {
      throw new ValidationError('Invalid response format for updateTenant');
    }
    return row;
  }

  /**
   * Public GraphQL `myTenant` for the authenticated app-user token (includes plan_tier).
   * Use against `/secured/graphql` (or public) with the JWT from `loginUser`.
   */
  async myTenant(): Promise<MyTenant> {
    const query = `
      query MyTenant {
        myTenant {
          id
          name
          domain
          status
          plan_tier
        }
      }
    `;
    const response = await this.executeGraphQL(query, {});
    const raw = response.data?.myTenant as MyTenant | undefined;
    if (!raw?.id?.trim()) {
      throw new ValidationError('Invalid response format for myTenant');
    }
    return raw;
  }

  /**
   * Public GraphQL `myEffectivePermissions` for the authenticated app-user token
   * (role ∩ tenant plan ceiling, quotas, grace). Use against `/secured/graphql`.
   */
  async myEffectivePermissions(): Promise<EffectivePermissionsSnapshot> {
    const response = await this.executeGraphQL(
      MY_EFFECTIVE_PERMISSIONS_QUERY,
      {}
    );
    const raw = response.data?.myEffectivePermissions as
      EffectivePermissionsSnapshot | null | undefined;
    if (!raw || typeof raw !== 'object') {
      throw new ValidationError(
        'Invalid response format for myEffectivePermissions'
      );
    }
    return raw;
  }

  /** Restore a soft-deleted catalog tenant (status=active). Content, owner, and relations stay. */
  async restoreTenant(tenantId: string): Promise<boolean> {
    this.assertOperatorCredential('restoreTenant');
    const tid = (tenantId ?? '').trim();
    if (!tid) {
      throw new ValidationError('tenantId is required');
    }
    const query = `
      mutation RestoreTenant($tenant_id: String!) {
        restoreTenant(tenant_id: $tenant_id)
      }
    `;
    const response = await this.executeGraphQL(query, { tenant_id: tid });
    const ok = response.data?.restoreTenant;
    if (typeof ok !== 'boolean') {
      throw new ValidationError('Invalid response format for restoreTenant');
    }
    return ok;
  }

  /** Soft-delete a catalog tenant row (status=deleted). Content and mirror remain until Console hard delete. */
  async deleteTenant(tenantId: string): Promise<boolean> {
    this.assertOperatorCredential('deleteTenant');
    const tid = (tenantId ?? '').trim();
    if (!tid) {
      throw new ValidationError('tenantId is required');
    }
    const query = `
      mutation DeleteTenant($tenant_id: String!) {
        deleteTenant(tenant_id: $tenant_id)
      }
    `;
    const response = await this.executeGraphQL(query, { tenant_id: tid });
    const ok = response.data?.deleteTenant;
    if (typeof ok !== 'boolean') {
      throw new ValidationError('Invalid response format for deleteTenant');
    }
    return ok;
  }

  /** Suspend a tenant. Shop API and login treat it as not active. Reason `banned` is the ban label. */
  async suspendTenant(tenantId: string, reason?: string): Promise<boolean> {
    this.assertOperatorCredential('suspendTenant');
    const tid = (tenantId ?? '').trim();
    if (!tid) {
      throw new ValidationError('tenantId is required');
    }
    const query = `
      mutation SuspendTenant($tenant_id: String!, $reason: String) {
        suspendTenant(tenant_id: $tenant_id, reason: $reason) { id }
      }
    `;
    const response = await this.executeGraphQL(query, {
      tenant_id: tid,
      reason: (reason ?? '').trim() || 'suspended',
    });
    const row = response.data?.suspendTenant as { id?: string } | undefined;
    if (!row?.id) {
      throw new ValidationError('Invalid response format for suspendTenant');
    }
    return true;
  }

  async unsuspendTenant(tenantId: string): Promise<boolean> {
    this.assertOperatorCredential('unsuspendTenant');
    const tid = (tenantId ?? '').trim();
    if (!tid) {
      throw new ValidationError('tenantId is required');
    }
    const query = `
      mutation UnsuspendTenant($tenant_id: String!) {
        unsuspendTenant(tenant_id: $tenant_id) { id }
      }
    `;
    const response = await this.executeGraphQL(query, { tenant_id: tid });
    const row = response.data?.unsuspendTenant as { id?: string } | undefined;
    if (!row?.id) {
      throw new ValidationError('Invalid response format for unsuspendTenant');
    }
    return true;
  }

  /**
   * Create a project user (local password). Use `email` and/or `phone` per engine validation for the project identifier mode. Engine errors: `email already exists for this project`, `phone already exists for this project`.
   */
  async createUser(projectId: string, params: CreateUserParams): Promise<User> {
    this.assertOperatorCredential('createUser');
    const password = (params.password ?? '').trim();
    if (!password) {
      throw new ValidationError('password is required');
    }
    const query = `
      mutation CreateUser($project_id: String!, $password: String!, $role: String, $email: String, $phone: String, $tenant_id: String) {
        createUser(project_id: $project_id, password: $password, role: $role, email: $email, phone: $phone, tenant_id: $tenant_id) {
          id
          email
          phone
          role
          provider
          tenant_id
          status
          created_at
          updated_at
        }
      }
    `;
    const variables: Record<string, any> = {
      project_id: projectId,
      password,
    };
    const role = (params.role ?? '').trim();
    if (role) variables.role = role;
    const email = (params.email ?? '').trim();
    if (email) variables.email = email;
    const phone = (params.phone ?? '').trim();
    if (phone) variables.phone = phone;
    const tenantId = (params.tenantId ?? '').trim();
    if (tenantId) variables.tenant_id = tenantId;
    const response = await this.executeGraphQL(query, variables, {
      projectId,
      tenantId,
    });
    const u = response.data?.createUser;
    if (!u?.id) {
      throw new ValidationError('Invalid response format for createUser');
    }
    return u as User;
  }

  /**
   * Update a project user. Project scope is implied by the API key. Only include fields to change. Engine errors: `email already exists for this project`, `phone already exists for this project`.
   */
  async updateUser(userId: string, params: UpdateUserParams): Promise<User> {
    this.assertOperatorCredential('updateUser');
    const uid = (userId ?? '').trim();
    if (!uid) {
      throw new ValidationError('userId is required');
    }
    if (
      params.email === undefined &&
      params.phone === undefined &&
      params.role === undefined &&
      params.tenantId === undefined
    ) {
      throw new ValidationError('at least one field must be provided');
    }
    const query = `
      mutation UpdateUser($user_id: String!, $email: String, $phone: String, $role: String, $tenant_id: String) {
        updateUser(user_id: $user_id, email: $email, phone: $phone, role: $role, tenant_id: $tenant_id) {
          id
          email
          phone
          role
          provider
          tenant_id
          status
          created_at
          updated_at
        }
      }
    `;
    const variables: Record<string, any> = { user_id: uid };
    if (params.email !== undefined) variables.email = params.email;
    if (params.phone !== undefined) variables.phone = params.phone;
    if (params.role !== undefined) variables.role = params.role;
    if (params.tenantId !== undefined) variables.tenant_id = params.tenantId;
    const response = await this.executeGraphQL(query, variables);
    const u = response.data?.updateUser;
    if (!u?.id) {
      throw new ValidationError('Invalid response format for updateUser');
    }
    return u as User;
  }

  /** Set a new password for a project user (admin mutation resetUserPassword). */
  async resetUserPassword(userId: string, password: string): Promise<boolean> {
    this.assertOperatorCredential('resetUserPassword');
    const uid = (userId ?? '').trim();
    if (!uid) {
      throw new ValidationError('userId is required');
    }
    if (!(password ?? '').trim()) {
      throw new ValidationError('password is required');
    }
    const query = `
      mutation ResetUserPassword($user_id: String!, $password: String!) {
        resetUserPassword(user_id: $user_id, password: $password)
      }
    `;
    const response = await this.executeGraphQL(query, {
      user_id: uid,
      password,
    });
    const ok = response.data?.resetUserPassword;
    if (typeof ok !== 'boolean') {
      throw new ValidationError(
        'Invalid response format for resetUserPassword'
      );
    }
    return ok;
  }

  /**
   * Delete a project user by id. Project scope is implied by the API key.
   */
  async deleteUser(userId: string): Promise<boolean> {
    this.assertOperatorCredential('deleteUser');
    const uid = (userId ?? '').trim();
    if (!uid) {
      throw new ValidationError('userId is required');
    }
    const query = `
      mutation DeleteUser($user_id: String!) {
        deleteUser(user_id: $user_id)
      }
    `;
    const response = await this.executeGraphQL(query, { user_id: uid });
    const ok = response.data?.deleteUser;
    if (typeof ok !== 'boolean') {
      throw new ValidationError('Invalid response format for deleteUser');
    }
    return ok;
  }

  /** Upload a project file via POST /secured/files/upload (metadata in project DB). */
  async uploadFile(params: UploadFileParams): Promise<File> {
    const size =
      params.content instanceof ArrayBuffer
        ? params.content.byteLength
        : params.content.byteLength;
    if (!params.content || size === 0) {
      throw new ValidationError('file content is required');
    }
    const fileName = (params.fileName ?? '').trim() || 'upload';
    const form = new FormData();
    const bytes =
      params.content instanceof ArrayBuffer
        ? new Uint8Array(params.content)
        : params.content;
    const blob = new Blob([bytes as BlobPart]);
    form.append('file', blob, fileName);
    if (params.fileType?.trim()) {
      form.append('file_type', params.fileType.trim());
    }
    const body = await this.executeREST<{ file: File }>(
      'POST',
      FILES_UPLOAD_PATH,
      {
        formData: form,
      }
    );
    if (!body.file?.id) {
      throw new ValidationError('Invalid response format for uploadFile');
    }
    return body.file;
  }

  /** List project files via GET /secured/files/list. */
  async listFiles(
    fileType?: string,
    limit?: number,
    offset?: number
  ): Promise<FilesListResponse> {
    const body = await this.executeREST<{
      files: File[];
      total: number;
    }>('GET', FILES_LIST_PATH, {
      query: {
        file_type: fileType,
        limit,
        offset,
      },
    });
    return {
      files: body.files ?? [],
      total: body.total ?? 0,
    };
  }

  /** Delete project files via POST /secured/files/delete. */
  async deleteFiles(ids: string[]): Promise<DeleteFilesResponse> {
    if (!ids?.length) {
      throw new ValidationError('ids are required');
    }
    const body = await this.executeREST<DeleteFilesResponse>(
      'POST',
      FILES_DELETE_PATH,
      {
        jsonBody: { ids },
        allowFailure: true,
      }
    );
    const result: DeleteFilesResponse = {
      success: !!body.success,
      deleted_ids: body.deleted_ids ?? [],
      storage_failed: body.storage_failed,
      message: body.message,
    };
    if (!result.success && result.message) {
      throw new ValidationError(result.message);
    }
    return result;
  }

  /**
   * Get a single resource by model and ID
   */
  async getSingleResource(
    model: string,
    id: string,
    singlePageData: boolean = false
  ): Promise<DefaultDocumentStructure> {
    this.assertOperatorCredential('getSingleResource');
    const query = `
      query GetSingleData($model: String, $_id: String!, $single_page_data: Boolean) {
        getSingleData(model: $model, _id: $_id, single_page_data: $single_page_data) {
          _key
          data
          meta {
            created_at
            updated_at
            status
            revision
            revision_at
          }
          id
          expire_at
          relation_doc_id
          type
        }
      }
    `;

    const variables = {
      model,
      _id: id,
      single_page_data: singlePageData,
    };

    const response = await this.executeGraphQL(query, variables);

    if (!response.data?.getSingleData) {
      throw new ValidationError('Resource not found');
    }

    return response.data.getSingleData;
  }

  /**
   * Search resources in a model
   */
  async searchResources(
    model: string,
    filter: Record<string, any> = {},
    aggregate: boolean = false
  ): Promise<SearchResult> {
    this.assertOperatorCredential('searchResources');
    const query = `
      query GetModelData(
        $model: String!
        $page: Int
        $limit: Int
        $_key: JSON
        $where: JSON
        $search: String
      ) {
        getModelData(
          model: $model
          page: $page
          limit: $limit
          _key: $_key
          where: $where
          search: $search
        ) {
          results {
            id
            relation_doc_id
            data
            type
            expire_at
            meta {
              created_at
              updated_at
              status
              root_revision_id
            }
          }
          count
        }
      }
    `;

    // Only forward keys declared on the GraphQL operation (matches go-internal-sdk)
    const variables: Record<string, any> = { model };
    if (filter && typeof filter === 'object') {
      if (filter._key !== undefined) {
        variables._key = filter._key;
      }
      if (filter.page !== undefined) {
        variables.page = filter.page;
      }
      if (filter.limit !== undefined) {
        variables.limit = filter.limit;
      }
      if (filter.where !== undefined) {
        variables.where = filter.where;
      }
      if (filter.search !== undefined) {
        variables.search = filter.search;
      }
    }

    const response = await this.executeGraphQL(query, variables);

    if (!response.data?.getModelData) {
      throw new ValidationError('Invalid search response format');
    }

    return response.data.getModelData;
  }

  /**
   * Get related documents
   */
  async getRelationDocuments(
    id: string,
    connection: Record<string, any>
  ): Promise<SearchResult> {
    const query = `
      query GetModelData($model: String!, $page: Int, $limit: Int, $where: JSON, $search: String, $connection : ListAllDataDetailedOfAModelConnectionPayload) {
        getModelData(model: $model, page: $page, limit: $limit, where: $where, search: $search, connection: $connection) {
          results {
            id
            relation_doc_id
            data
            type
            expire_at
            meta {
              created_at
              updated_at
              status
              root_revision_id
            }
          }
          count
        }
      }
    `;

    const variables: Record<string, any> = {
      connection,
    };

    // Extract model from connection if available
    if (connection.model) {
      variables.model = connection.model;
    } else {
      throw new ValidationError('model is required in connection parameters');
    }
    this.assertOperatorCredential('getRelationDocuments');

    // Add filter parameters if provided in connection
    if (connection.filter) {
      const filter = connection.filter;
      if (filter.page !== undefined) {
        variables.page = filter.page;
      }
      if (filter.limit !== undefined) {
        variables.limit = filter.limit;
      }
      if (filter.where !== undefined) {
        variables.where = filter.where;
      }
      if (filter.search !== undefined) {
        variables.search = filter.search;
      }
    }

    const response = await this.executeGraphQL(query, variables);

    if (!response.data?.getModelData) {
      throw new ValidationError('Invalid relation documents response format');
    }

    return response.data.getModelData;
  }

  /**
   * Create a new resource
   */
  async createNewResource(
    request: CreateAndUpdateRequest
  ): Promise<DefaultDocumentStructure> {
    if (!request.model) {
      throw new ValidationError('model is required');
    }

    if (!request.payload) {
      throw new ValidationError('payload is required');
    }
    this.assertOperatorCredential('createNewResource');

    const query = `
      mutation CreateNewData($model: String!, $single_page_data: Boolean, $payload: JSON!, $connect: JSON) {
        upsertModelData(
          connect: $connect
          model_name: $model
          single_page_data: $single_page_data
          payload: $payload
        ) {
          id
          type
          data
          meta {
            created_at
            updated_at
            status
            revision
            revision_at
          }
        }
      }
    `;

    const variables: Record<string, any> = {
      model: request.model,
      payload: request.payload,
      single_page_data: request.singlePageData || false,
    };

    if (request.connect) {
      variables.connect = request.connect;
    }

    const response = await this.executeGraphQL(query, variables);

    if (!response.data?.upsertModelData) {
      throw new ValidationError('Invalid create response format');
    }

    return response.data.upsertModelData;
  }

  /**
   * Update an existing resource
   */
  async updateResource(
    request: CreateAndUpdateRequest
  ): Promise<DefaultDocumentStructure> {
    if (!request.id) {
      throw new ValidationError('id is required');
    }

    if (!request.model) {
      throw new ValidationError('model is required');
    }

    if (!request.payload) {
      throw new ValidationError('payload is required');
    }
    this.assertOperatorCredential('updateResource');

    const query = `
      mutation UpdateModelData($_id: String!, $model: String!, $single_page_data: Boolean, $force_update: Boolean, $payload: JSON!, $connect: JSON, $disconnect: JSON) {
        upsertModelData(
          connect: $connect
          model_name: $model
          single_page_data: $single_page_data
          force_update: $force_update
          disconnect: $disconnect
          _id: $_id
          payload: $payload
        ) {
          id
          type
          data
          meta {
            created_at
            updated_at
            status
            revision
            revision_at
          }
        }
      }
    `;

    const variables: Record<string, any> = {
      _id: request.id,
      model: request.model,
      payload: request.payload,
      single_page_data: request.singlePageData || false,
      force_update: request.forceUpdate || false,
    };

    if (request.connect) {
      variables.connect = request.connect;
    }
    if (request.disconnect) {
      variables.disconnect = request.disconnect;
    }

    const response = await this.executeGraphQL(query, variables);

    if (!response.data?.upsertModelData) {
      throw new ValidationError('Invalid update response format');
    }

    return response.data.upsertModelData;
  }

  /**
   * Delete a resource by model and ID
   */
  async deleteResource(model: string, id: string): Promise<void> {
    this.assertOperatorCredential('deleteResource');
    const query = `
      mutation DeleteData($model: String!, $_id: String!) {
        deleteModelData(model_name: $model, _id: $_id) {
          id
        }
      }
    `;

    const variables = {
      model,
      _id: id,
    };

    await this.executeGraphQL(query, variables);
  }

  /**
   * Debug is used to debug the plugin, you can pass data here to debug the plugin
   */
  async debug(stage: string, ...data: any[]): Promise<any> {
    this.assertOperatorCredential('debug');
    const query = `
      mutation Debug($stage: String!, $data: JSON) {
        debug(stage: $stage, data: $data) {
          message
          data
        }
      }
    `;

    const variables = {
      stage,
      data,
    };

    const response = await this.executeGraphQL(query, variables);

    return response.data?.debug;
  }

  /** Plugin REST (`{origin}/plugin{path}`); see `plugin()`. */
  private async executePluginREST<T>(
    method: 'GET' | 'POST',
    path: string,
    options?: {
      query?: PluginQuery;
      jsonBody?: Record<string, unknown>;
      projectId?: string;
      tenantId?: string;
    }
  ): Promise<T> {
    const base = deriveSystemAPIBaseURL(this.baseURL).replace(/\/$/, '');
    const url = new URL(`${base}/plugin${path.startsWith('/') ? path : `/${path}`}`);
    for (const [k, v] of Object.entries(options?.query ?? {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    const headers: Record<string, string> = {
      ...this.authHeaders({ projectId: options?.projectId, tenantId: options?.tenantId }),
    };
    if (options?.jsonBody) headers['Content-Type'] = 'application/json';
    try {
      const response = await this.httpClient.request({ method, url: url.toString(), headers, data: options?.jsonBody });
      return response.data as T;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const data = error.response?.data as { message?: unknown; error?: unknown };
        const msg =
          typeof data?.error === 'string' ? data.error : typeof data?.message === 'string' ? data.message : error.message;
        throw new ApitoError(msg, 'HTTP_ERROR', error.response?.status, error.response?.data);
      }
      throw error;
    }
  }

  private async executeProjectPayment<T>(
    method: 'GET' | 'POST',
    path: string,
    options?: {
      jsonBody?: Record<string, unknown>;
      projectId?: string;
      tenantId?: string;
    }
  ): Promise<T> {
    this.assertProjectPaymentCredential('projectPayment');
    const base = deriveSystemAPIBaseURL(this.baseURL);
    const url = `${base.replace(/\/$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
    const headers: Record<string, string> = {
      ...this.authHeaders(options),
      'Content-Type': 'application/json',
    };
    try {
      const response = await this.httpClient.request({
        method,
        url,
        headers,
        data: options?.jsonBody,
      });
      return response.data as T;
    } catch (error) {
      if (axios.isAxiosError(error)) {
        const data = error.response?.data as {
          message?: unknown;
          error?: unknown;
        };
        const msg =
          typeof data?.message === 'string'
            ? data.message
            : typeof data?.error === 'string'
              ? data.error
              : error.message;
        throw new ApitoError(
          msg,
          'HTTP_ERROR',
          error.response?.status,
          error.response?.data
        );
      }
      throw error;
    }
  }

  private static readonly TENANT_SUBSCRIPTION_FIELDS = `
    id project_id tenant_id plan_tier provider status
    billing_contact_user_id external_subscription_id product_id
    current_period_start current_period_end billing_interval_months cancel_at
    auto_renew auto_renew_invoice_status payment_required
    custom_monthly_amount custom_currency price_approval_id billing_purpose plugin_fields
    created_by notes partner_id manage_url created_at updated_at
    trial_ends_at next_invoice_amount next_invoice_currency
    grace_days effective_grace_days ended_at replaced_by replaces
  `;

  private static readonly TENANT_INVOICE_FIELDS = `
    id subscription_id project_id tenant_id amount currency status
    provider billing_purpose charge_kind months_covered refunded_at external_payment_id
    notes issued_at paid_at created_at updated_at
  `;

  /** List-only invoice fields (joined tenant and plan). */
  private static readonly TENANT_INVOICE_LIST_FIELDS = `
    ${ApitoClient.TENANT_INVOICE_FIELDS} tenant_name plan_tier plan_name
  `;

  /** Manual / cash tenant subscription (system GraphQL). Sets `plan_tier` on the catalog tenant. */
  async createTenantSubscription(
    params: CreateTenantSubscriptionParams
  ): Promise<ProjectTenantSubscription> {
    this.assertOperatorCredential('createTenantSubscription');
    const tenantId = (params.tenantId ?? '').trim();
    const planTier = (params.planTier ?? '').trim();
    if (!tenantId) {
      throw new ValidationError('tenantId is required');
    }
    if (!planTier) {
      throw new ValidationError('planTier is required');
    }
    const query = `
      mutation CreateTenantSubscription(
        $tenant_id: String!
        $plan_tier: String!
        $billing_contact_user_id: String
        $notes: String
        $issue_invoice: Boolean
        $amount: Float
        $currency: String
        $billing_purpose: String
        $partner_id: String
        $billing_interval_months: Int
        $custom_monthly_amount: Float
        $setup_amount: Float
        $price_approval_id: String
        $price_override_reason: String
        $trial_days: Int
        $trial_ends_at: String
        $grace_days: Int
        $auto_renew: Boolean
        $auto_renew_invoice_status: String
        $replace: Boolean
        $plugin_fields: JSON
      ) {
        createTenantSubscription(
          tenant_id: $tenant_id
          plan_tier: $plan_tier
          billing_contact_user_id: $billing_contact_user_id
          notes: $notes
          issue_invoice: $issue_invoice
          amount: $amount
          currency: $currency
          billing_purpose: $billing_purpose
          partner_id: $partner_id
          billing_interval_months: $billing_interval_months
          custom_monthly_amount: $custom_monthly_amount
          setup_amount: $setup_amount
          price_approval_id: $price_approval_id
          price_override_reason: $price_override_reason
          trial_days: $trial_days
          trial_ends_at: $trial_ends_at
          grace_days: $grace_days
          auto_renew: $auto_renew
          auto_renew_invoice_status: $auto_renew_invoice_status
          replace: $replace
          plugin_fields: $plugin_fields
        ) {
          ${ApitoClient.TENANT_SUBSCRIPTION_FIELDS}
        }
      }
    `;
    const variables: Record<string, unknown> = {
      tenant_id: tenantId,
      plan_tier: planTier,
    };
    const bc = (params.billingContactUserId ?? '').trim();
    if (bc) variables.billing_contact_user_id = bc;
    const notes = (params.notes ?? '').trim();
    if (notes) variables.notes = notes;
    if (params.issueInvoice !== undefined)
      variables.issue_invoice = params.issueInvoice;
    if (params.amount !== undefined) variables.amount = params.amount;
    const currency = (params.currency ?? '').trim();
    if (currency) variables.currency = currency;
    const purpose = (params.billingPurpose ?? '').trim();
    if (purpose) variables.billing_purpose = purpose;
    const partnerId = (params.partnerId ?? '').trim();
    if (partnerId) variables.partner_id = partnerId;
    if (params.billingIntervalMonths !== undefined) {
      variables.billing_interval_months = params.billingIntervalMonths;
    }
    if (params.customMonthlyAmount !== undefined) {
      variables.custom_monthly_amount = params.customMonthlyAmount;
    }
    if (params.setupAmount !== undefined) variables.setup_amount = params.setupAmount;
    const approval = (params.priceApprovalId ?? '').trim();
    if (approval) variables.price_approval_id = approval;
    const createOverride = (params.priceOverrideReason ?? '').trim();
    if (createOverride) variables.price_override_reason = createOverride;
    if (params.trialDays !== undefined) variables.trial_days = params.trialDays;
    const trialEndsAt = (params.trialEndsAt ?? '').trim();
    if (trialEndsAt) variables.trial_ends_at = trialEndsAt;
    if (params.graceDays !== undefined) variables.grace_days = params.graceDays;
    if (params.autoRenew !== undefined) variables.auto_renew = params.autoRenew;
    const createRenewStatus = (params.autoRenewInvoiceStatus ?? '').trim();
    if (createRenewStatus) variables.auto_renew_invoice_status = createRenewStatus;
    if (params.replace !== undefined) variables.replace = params.replace;
    if (params.pluginFields !== undefined) variables.plugin_fields = params.pluginFields;
    const response = await this.executeGraphQL(query, variables, { tenantId });
    const row = response.data?.createTenantSubscription as
      ProjectTenantSubscription | undefined;
    if (!row?.id) {
      throw new ValidationError(
        'Invalid response format for createTenantSubscription'
      );
    }
    return row;
  }

  async updateTenantSubscription(
    params: UpdateTenantSubscriptionParams
  ): Promise<ProjectTenantSubscription> {
    this.assertOperatorCredential('updateTenantSubscription');
    const subscriptionId = (params.subscriptionId ?? '').trim();
    if (!subscriptionId) {
      throw new ValidationError('subscriptionId is required');
    }
    const query = `
      mutation UpdateTenantSubscription(
        $subscription_id: String!
        $plan_tier: String
        $status: String
        $billing_contact_user_id: String
        $notes: String
        $partner_id: String
        $current_period_end: String
        $billing_interval_months: Int
        $auto_renew: Boolean
        $auto_renew_invoice_status: String
        $grace_days: Int
        $trial_ends_at: String
        $custom_monthly_amount: Float
        $custom_currency: String
        $price_override_reason: String
        $plugin_fields: JSON
      ) {
        updateTenantSubscription(
          subscription_id: $subscription_id
          plan_tier: $plan_tier
          status: $status
          billing_contact_user_id: $billing_contact_user_id
          notes: $notes
          partner_id: $partner_id
          current_period_end: $current_period_end
          billing_interval_months: $billing_interval_months
          auto_renew: $auto_renew
          auto_renew_invoice_status: $auto_renew_invoice_status
          grace_days: $grace_days
          trial_ends_at: $trial_ends_at
          custom_monthly_amount: $custom_monthly_amount
          custom_currency: $custom_currency
          price_override_reason: $price_override_reason
          plugin_fields: $plugin_fields
        ) {
          ${ApitoClient.TENANT_SUBSCRIPTION_FIELDS}
        }
      }
    `;
    const variables: Record<string, unknown> = {
      subscription_id: subscriptionId,
    };
    const planTier = (params.planTier ?? '').trim();
    if (planTier) variables.plan_tier = planTier;
    const status = (params.status ?? '').trim();
    if (status) variables.status = status;
    const bc = (params.billingContactUserId ?? '').trim();
    if (bc) variables.billing_contact_user_id = bc;
    if (params.notes !== undefined) variables.notes = params.notes;
    if (params.partnerId !== undefined) {
      variables.partner_id = params.partnerId.trim();
    }
    if (params.currentPeriodEnd !== undefined) {
      variables.current_period_end = params.currentPeriodEnd.trim();
    }
    if (params.billingIntervalMonths !== undefined) {
      variables.billing_interval_months = params.billingIntervalMonths;
    }
    if (params.autoRenew !== undefined) variables.auto_renew = params.autoRenew;
    const autoStatus = (params.autoRenewInvoiceStatus ?? '').trim();
    if (autoStatus) variables.auto_renew_invoice_status = autoStatus;
    if (params.graceDays !== undefined) {
      // null or -1 resets to the project default (3 days).
      variables.grace_days = params.graceDays === null ? -1 : params.graceDays;
    }
    const updTrialEnd = (params.trialEndsAt ?? '').trim();
    if (updTrialEnd) variables.trial_ends_at = updTrialEnd;
    if (params.customMonthlyAmount !== undefined) {
      variables.custom_monthly_amount = params.customMonthlyAmount;
    }
    if (params.customCurrency !== undefined) {
      variables.custom_currency = params.customCurrency.trim();
    }
    if (params.pluginFields !== undefined) variables.plugin_fields = params.pluginFields;
    const updateOverride = (params.priceOverrideReason ?? '').trim();
    if (updateOverride) variables.price_override_reason = updateOverride;
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.updateTenantSubscription as
      ProjectTenantSubscription | undefined;
    if (!row?.id) {
      throw new ValidationError(
        'Invalid response format for updateTenantSubscription'
      );
    }
    return row;
  }

  /**
   * Cancel a tenant SaaS subscription.
   * - REST (Play/Paddle): pass `projectId` + `tenantId`.
   * - GraphQL (manual/cash ledger): pass only `subscriptionId`.
   */
  async cancelTenantSubscription(
    params:
      CancelTenantSubscriptionParams | CancelTenantSubscriptionGraphQLParams
  ): Promise<ProjectTenantSubscription> {
    this.assertOperatorCredential('cancelTenantSubscription');
    if ('projectId' in params && (params.projectId ?? '').trim()) {
      return this.cancelTenantSubscriptionRest(params);
    }
    const gql = params as CancelTenantSubscriptionGraphQLParams;
    const subscriptionId = (gql.subscriptionId ?? '').trim();
    if (!subscriptionId) {
      throw new ValidationError('subscriptionId is required');
    }
    const query = `
      mutation CancelTenantSubscription(
        $subscription_id: String!
        $mode: String
        $force_ledger_only: Boolean
      ) {
        cancelTenantSubscription(
          subscription_id: $subscription_id
          mode: $mode
          force_ledger_only: $force_ledger_only
        ) {
          ${ApitoClient.TENANT_SUBSCRIPTION_FIELDS}
        }
      }
    `;
    const variables: Record<string, unknown> = {
      subscription_id: subscriptionId,
    };
    const mode = (gql.mode ?? '').trim();
    if (mode) variables.mode = mode;
    if (gql.forceLedgerOnly !== undefined)
      variables.force_ledger_only = gql.forceLedgerOnly;
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.cancelTenantSubscription as
      ProjectTenantSubscription | undefined;
    if (!row?.id) {
      throw new ValidationError(
        'Invalid response format for cancelTenantSubscription'
      );
    }
    return row;
  }

  async createTenantInvoice(
    params: CreateTenantInvoiceParams
  ): Promise<ProjectTenantInvoice> {
    this.assertOperatorCredential('createTenantInvoice');
    const subscriptionId = (params.subscriptionId ?? '').trim();
    if (!subscriptionId) {
      throw new ValidationError('subscriptionId is required');
    }
    if (params.amount == null || Number.isNaN(params.amount)) {
      throw new ValidationError('amount is required');
    }
    const query = `
      mutation CreateTenantInvoice(
        $subscription_id: String!
        $amount: Float!
        $currency: String
        $status: String
        $provider: String
        $notes: String
        $billing_purpose: String
        $charge_kind: String
        $months_covered: Int
      ) {
        createTenantInvoice(
          subscription_id: $subscription_id
          amount: $amount
          currency: $currency
          status: $status
          provider: $provider
          notes: $notes
          billing_purpose: $billing_purpose
          charge_kind: $charge_kind
          months_covered: $months_covered
        ) {
          ${ApitoClient.TENANT_INVOICE_FIELDS}
        }
      }
    `;
    const variables: Record<string, unknown> = {
      subscription_id: subscriptionId,
      amount: params.amount,
    };
    const currency = (params.currency ?? '').trim();
    if (currency) variables.currency = currency;
    const status = (params.status ?? '').trim();
    if (status) variables.status = status;
    const provider = (params.provider ?? '').trim();
    if (provider) variables.provider = provider;
    const notes = (params.notes ?? '').trim();
    if (notes) variables.notes = notes;
    const purpose = (params.billingPurpose ?? '').trim();
    if (purpose) variables.billing_purpose = purpose;
    const kind = (params.chargeKind ?? '').trim();
    if (kind) variables.charge_kind = kind;
    if (params.monthsCovered !== undefined) variables.months_covered = params.monthsCovered;
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.createTenantInvoice as
      ProjectTenantInvoice | undefined;
    if (!row?.id) {
      throw new ValidationError(
        'Invalid response format for createTenantInvoice'
      );
    }
    return row;
  }

  /** Tenant subscriptions with server-side partner, tenant, and status filters (max 200 per page). */
  async listTenantSubscribers(
    params?: ListTenantSubscribersParams
  ): Promise<ListTenantSubscribersResponse> {
    this.assertOperatorCredential('listTenantSubscribers');
    const query = `
      query ListTenantSubscribers($paying_only: Boolean, $partner_id: String, $tenant_id: String, $status: String, $billing_purpose: String, $plugin_field: PluginFieldFilter, $limit: Int, $offset: Int) {
        listTenantSubscribers(paying_only: $paying_only, partner_id: $partner_id, tenant_id: $tenant_id, status: $status, billing_purpose: $billing_purpose, plugin_field: $plugin_field, limit: $limit, offset: $offset) {
          total
          subscriptions {
            ${ApitoClient.TENANT_SUBSCRIPTION_FIELDS}
          }
        }
      }
    `;
    const variables: Record<string, unknown> = {};
    if (params?.payingOnly !== undefined) variables.paying_only = params.payingOnly;
    for (const [key, value] of [
      ['partner_id', params?.partnerId],
      ['tenant_id', params?.tenantId],
      ['status', params?.status],
      ['billing_purpose', params?.billingPurpose],
    ] as const) {
      const v = (value ?? '').trim();
      if (v) variables[key] = v;
    }
    const subPluginField = pluginFieldVariable(params?.pluginField);
    if (subPluginField) variables.plugin_field = subPluginField;
    if (params?.limit !== undefined) variables.limit = params.limit;
    if (params?.offset !== undefined) variables.offset = params.offset;
    const response = await this.executeGraphQL(query, variables);
    const raw = response.data?.listTenantSubscribers as
      | { total?: number; subscriptions?: ProjectTenantSubscription[] }
      | undefined;
    if (!raw) {
      throw new ValidationError(
        'Invalid response format for listTenantSubscribers'
      );
    }
    return {
      total: typeof raw.total === 'number' ? raw.total : 0,
      subscriptions: raw.subscriptions ?? [],
    };
  }

  /** Tenant invoices with server-side filters (max 200 per page). */
  async listTenantInvoices(
    params?: ListTenantInvoicesParams
  ): Promise<ListTenantInvoicesResponse> {
    this.assertOperatorCredential('listTenantInvoices');
    const query = `
      query ListTenantInvoices(
        $subscription_id: String $tenant_id: String $tenant_name: String $plan_tier: String
        $include_adjustments: Boolean $partner_id: String $status: String $charge_kind: String
        $plugin_field: PluginFieldFilter $limit: Int $offset: Int
      ) {
        listTenantInvoices(
          subscription_id: $subscription_id tenant_id: $tenant_id tenant_name: $tenant_name plan_tier: $plan_tier
          include_adjustments: $include_adjustments partner_id: $partner_id status: $status charge_kind: $charge_kind
          plugin_field: $plugin_field limit: $limit offset: $offset
        ) {
          total
          invoices {
            ${ApitoClient.TENANT_INVOICE_LIST_FIELDS}
          }
        }
      }
    `;
    const variables: Record<string, unknown> = {};
    for (const [key, value] of [
      ['subscription_id', params?.subscriptionId],
      ['tenant_id', params?.tenantId],
      ['tenant_name', params?.tenantName],
      ['plan_tier', params?.planTier],
      ['partner_id', params?.partnerId],
      ['status', params?.status],
      ['charge_kind', params?.chargeKind],
    ] as const) {
      const v = (value ?? '').trim();
      if (v) variables[key] = v;
    }
    if (params?.includeAdjustments !== undefined) {
      variables.include_adjustments = params.includeAdjustments;
    }
    const invPluginField = pluginFieldVariable(params?.pluginField);
    if (invPluginField) variables.plugin_field = invPluginField;
    if (params?.limit !== undefined) variables.limit = params.limit;
    if (params?.offset !== undefined) variables.offset = params.offset;
    const response = await this.executeGraphQL(query, variables);
    const raw = response.data?.listTenantInvoices as
      { total?: number; invoices?: ProjectTenantInvoice[] } | undefined;
    if (!raw) {
      throw new ValidationError(
        'Invalid response format for listTenantInvoices'
      );
    }
    return {
      total: typeof raw.total === 'number' ? raw.total : 0,
      invoices: raw.invoices ?? [],
    };
  }

  /** Deletes an invoice. Partner commission on it is reversed. */
  async deleteTenantInvoice(invoiceId: string): Promise<boolean> {
    this.assertOperatorCredential('deleteTenantInvoice');
    const id = (invoiceId ?? '').trim();
    if (!id) throw new ValidationError('invoiceId is required');
    const response = await this.executeGraphQL(
      `mutation DeleteTenantInvoice($invoice_id: String!) { deleteTenantInvoice(invoice_id: $invoice_id) }`,
      { invoice_id: id }
    );
    return response.data?.deleteTenantInvoice === true;
  }

  /** Deletes a subscription row (ledger only). */
  async deleteTenantSubscription(subscriptionId: string): Promise<boolean> {
    this.assertOperatorCredential('deleteTenantSubscription');
    const id = (subscriptionId ?? '').trim();
    if (!id) throw new ValidationError('subscriptionId is required');
    const response = await this.executeGraphQL(
      `mutation DeleteTenantSubscription($subscription_id: String!) { deleteTenantSubscription(subscription_id: $subscription_id) }`,
      { subscription_id: id }
    );
    return response.data?.deleteTenantSubscription === true;
  }

  /** Marks a paid invoice refunded. Partner commission on it is reversed or clawed back. */
  async refundTenantInvoice(invoiceId: string, note?: string): Promise<ProjectTenantInvoice> {
    this.assertOperatorCredential('refundTenantInvoice');
    const id = (invoiceId ?? '').trim();
    if (!id) throw new ValidationError('invoiceId is required');
    const variables: Record<string, unknown> = { invoice_id: id };
    if ((note ?? '').trim()) variables.note = note!.trim();
    const response = await this.executeGraphQL(
      `mutation RefundTenantInvoice($invoice_id: String!, $note: String) {
        refundTenantInvoice(invoice_id: $invoice_id, note: $note) { ${ApitoClient.TENANT_INVOICE_FIELDS} }
      }`,
      variables
    );
    const row = response.data?.refundTenantInvoice as ProjectTenantInvoice | undefined;
    if (!row?.id) throw new ValidationError('Invalid response format for refundTenantInvoice');
    return row;
  }

  /** Voids a draft or issued invoice (for example one billed during a free trial). Paid invoices must be refunded. */
  async voidTenantInvoice(invoiceId: string, note?: string): Promise<ProjectTenantInvoice> {
    this.assertOperatorCredential('voidTenantInvoice');
    const id = (invoiceId ?? '').trim();
    if (!id) throw new ValidationError('invoiceId is required');
    const variables: Record<string, unknown> = { invoice_id: id };
    if ((note ?? '').trim()) variables.note = note!.trim();
    const response = await this.executeGraphQL(
      `mutation VoidTenantInvoice($invoice_id: String!, $note: String) {
        voidTenantInvoice(invoice_id: $invoice_id, note: $note) { ${ApitoClient.TENANT_INVOICE_FIELDS} }
      }`,
      variables
    );
    const row = response.data?.voidTenantInvoice as ProjectTenantInvoice | undefined;
    if (!row?.id) throw new ValidationError('Invalid response format for voidTenantInvoice');
    return row;
  }

  /**
   * One subscription with its balance (due, open invoices, last paid) and its payment
   * transactions. Returns null when the subscription is not found.
   */
  async getTenantSubscriptionDetail(
    tenantId: string,
    subscriptionId: string
  ): Promise<ProjectTenantSubscription | null> {
    this.assertOperatorCredential('getTenantSubscriptionDetail');
    const tid = (tenantId ?? '').trim();
    const sid = (subscriptionId ?? '').trim();
    if (!tid) throw new ValidationError('tenantId is required');
    if (!sid) throw new ValidationError('subscriptionId is required');
    const response = await this.executeGraphQL(
      `query TenantSubscriptionDetail($tenant_id: String) {
        listTenantSubscribers(tenant_id: $tenant_id, paying_only: false, limit: 200) {
          subscriptions {
            ${ApitoClient.TENANT_SUBSCRIPTION_FIELDS}
            due_amount open_invoice_count last_paid_at
            transactions {
              id provider flow status amount currency verified_amount
              provider_payment_id error_message created_at completed_at
              invoice_id fulfillment_status
            }
          }
        }
      }`,
      { tenant_id: tid }
    );
    const rows = (response.data?.listTenantSubscribers?.subscriptions ?? []) as ProjectTenantSubscription[];
    return rows.find((r) => r.id === sid) ?? null;
  }

  async getProjectPlans(): Promise<ProjectPlan[]> {
    this.assertOperatorCredential('getProjectPlans');
    const query = `
      query GetProjectPlans {
        getProjectPlans {
          id
          name
          description
          currency
          price_monthly
          prices
          quotas
          provider_products
          system_generated
        }
      }
    `;
    const response = await this.executeGraphQL(query, {});
    const rows = response.data?.getProjectPlans as ProjectPlan[] | undefined;
    return (rows ?? []).filter((row) => Boolean(row?.id));
  }

  /**
   * One plugin's state for this client's project: installed on the engine, its process running,
   * and activated in the project. Use it to check that a plugin works for a project, and that
   * this client can reach it. Needs `plugins.read`.
   */
  async getPluginStatus(pluginId: string): Promise<PluginStatus> {
    this.assertOperatorCredential('getPluginStatus');
    const id = (pluginId ?? '').trim();
    if (!id) {
      throw new Error('getPluginStatus: pluginId is required');
    }
    const response = await this.executeGraphQL(
      `query PluginStatus($plugin_id: String!) {
        pluginStatus(plugin_id: $plugin_id) {
          plugin_id project_id title version installed running activated
        }
      }`,
      { plugin_id: id }
    );
    const status = response.data?.pluginStatus as PluginStatus | undefined;
    if (!status) {
      throw new Error('getPluginStatus: the engine returned no status');
    }
    return status;
  }

  /** Download the Apito receipt PDF. Header comes from the workspace invoice profile. */
  async downloadInvoiceReceipt(
    projectId: string,
    invoiceId: string
  ): Promise<ArrayBuffer> {
    this.assertProjectPaymentCredential('downloadInvoiceReceipt');
    const pid = (projectId ?? '').trim();
    const iid = (invoiceId ?? '').trim();
    if (!pid || !iid) {
      throw new ValidationError('projectId and invoiceId are required');
    }
    const base = deriveSystemAPIBaseURL(this.baseURL);
    const url = `${base}/system/v1/project-payment/projects/${encodeURIComponent(pid)}/invoices/${encodeURIComponent(iid)}/receipt.pdf`;
    const response = await this.httpClient.get<ArrayBuffer>(url, {
      responseType: 'arraybuffer',
    });
    return response.data;
  }

  /** Flip an issued invoice to paid on the same row. */
  async markInvoicePaid(invoiceId: string): Promise<ProjectTenantInvoice> {
    this.assertOperatorCredential('markInvoicePaid');
    const id = (invoiceId ?? '').trim();
    if (!id) {
      throw new ValidationError('invoiceId is required');
    }
    const query = `
      mutation MarkInvoicePaid($invoice_id: String!) {
        markInvoicePaid(invoice_id: $invoice_id) {
          ${ApitoClient.TENANT_INVOICE_FIELDS}
        }
      }
    `;
    const response = await this.executeGraphQL(query, { invoice_id: id });
    const row = response.data?.markInvoicePaid as
      ProjectTenantInvoice | undefined;
    if (!row?.id) {
      throw new ValidationError('Invalid response format for markInvoicePaid');
    }
    return row;
  }

  async getInvoiceProfile(): Promise<InvoiceProfile> {
    this.assertOperatorCredential('getInvoiceProfile');
    const query = `
      query GetInvoiceProfile {
        getInvoiceProfile {
          organization_id legal_name logo_url address phone extra_lines updated_at
        }
      }
    `;
    const response = await this.executeGraphQL(query, {});
    const row = response.data?.getInvoiceProfile as InvoiceProfile | undefined;
    return row ?? {};
  }

  async updateInvoiceProfile(params: {
    legalName?: string;
    logoUrl?: string;
    address?: string;
    phone?: string;
    extraLines?: string;
  }): Promise<InvoiceProfile> {
    this.assertOperatorCredential('updateInvoiceProfile');
    const query = `
      mutation UpdateInvoiceProfile(
        $legal_name: String
        $logo_url: String
        $address: String
        $phone: String
        $extra_lines: String
      ) {
        updateInvoiceProfile(
          legal_name: $legal_name
          logo_url: $logo_url
          address: $address
          phone: $phone
          extra_lines: $extra_lines
        ) {
          organization_id legal_name logo_url address phone extra_lines updated_at
        }
      }
    `;
    const response = await this.executeGraphQL(query, {
      legal_name: params.legalName,
      logo_url: params.logoUrl,
      address: params.address,
      phone: params.phone,
      extra_lines: params.extraLines,
    });
    const row = response.data?.updateInvoiceProfile as
      InvoiceProfile | undefined;
    if (!row) {
      throw new ValidationError(
        'Invalid response format for updateInvoiceProfile'
      );
    }
    return row;
  }

  async getProjectPaymentProviders(): Promise<ProjectPaymentProviders> {
    this.assertOperatorCredential('getProjectPaymentProviders');
    const query = `
      query GetProjectPaymentProviders {
        getProjectPaymentProviders {
          project_id
          webhook_urls
          updated_at
        }
      }
    `;
    const response = await this.executeGraphQL(query, {});
    const raw = response.data?.getProjectPaymentProviders as
      ProjectPaymentProviders | undefined;
    if (!raw) {
      throw new ValidationError(
        'Invalid response format for getProjectPaymentProviders'
      );
    }
    return raw;
  }

  async updateProjectPaymentProviders(
    _params: UpdateProjectPaymentProvidersParams
  ): Promise<ProjectPaymentProviders> {
    throw new ValidationError(
      'Payment provider settings live on the installed payment plugin'
    );
  }

  /**
   * Signed-in Custom payment. Returns the subscription when the project creates one.
   * An accepted webhook with subscriber creation off returns null.
   */
  async submitCustomPayment(
    params: SubmitCustomPaymentParams
  ): Promise<ProjectTenantSubscription | null> {
    const projectId = params.projectId.trim();
    const tenantId = params.tenantId.trim();
    if (!projectId || !tenantId) {
      throw new ValidationError('projectId and tenantId are required');
    }
    const path = `/system/v1/project-payment/projects/${encodeURIComponent(projectId)}/providers/custom/submit`;
    const row = await this.executeProjectPayment<ProjectTenantSubscription>(
      'POST',
      path,
      {
        jsonBody: {
          email: params.email ?? '',
          plan: params.plan,
          amount: params.amount,
          currency: params.currency,
          period_months: params.periodMonths,
          tenant_id: tenantId,
          payment_reference: params.paymentReference,
        },
        projectId,
        tenantId,
      }
    );
    if (!row?.id) return null;
    return row;
  }

  /** Invoices for the signed-in tenant. Operator listing stays on `listTenantInvoices`. */
  async listSignedInTenantInvoices(
    projectId: string,
    tenantId: string
  ): Promise<ProjectTenantInvoice[]> {
    const pid = projectId.trim();
    const tid = tenantId.trim();
    if (!pid || !tid) {
      throw new ValidationError('projectId and tenantId are required');
    }
    const path = `/system/v1/project-payment/projects/${encodeURIComponent(pid)}/tenants/${encodeURIComponent(tid)}/invoices`;
    const row = await this.executeProjectPayment<{
      invoices?: ProjectTenantInvoice[];
    }>('GET', path, { projectId: pid, tenantId: tid });
    return row.invoices ?? [];
  }

  private static readonly PARTNER_FIELDS = `
    id organization_id name email phone avatar_url status is_default commission_percent created_at updated_at
  `;

  /** Workspace-global partner catalog (not per-project). */
  async searchPartners(params?: {
    q?: string;
    limit?: number;
    offset?: number;
  }): Promise<SearchPartnersResponse> {
    this.assertOperatorCredential('searchPartners');
    const query = `
      query SearchPartners($q: String, $limit: Int, $offset: Int) {
        searchPartners(q: $q, limit: $limit, offset: $offset) {
          total
          results { ${ApitoClient.PARTNER_FIELDS} }
        }
      }
    `;
    const variables: Record<string, unknown> = {};
    const q = (params?.q ?? '').trim();
    if (q) variables.q = q;
    if (params?.limit !== undefined) variables.limit = params.limit;
    if (params?.offset !== undefined) variables.offset = params.offset;
    const response = await this.executeGraphQL(query, variables);
    const raw = response.data?.searchPartners as
      SearchPartnersResponse | undefined;
    if (!raw) {
      throw new ValidationError('Invalid response format for searchPartners');
    }
    return {
      results: (raw.results ?? []) as ProPartner[],
      total: typeof raw.total === 'number' ? raw.total : 0,
    };
  }

  async createPartner(params: CreatePartnerParams): Promise<ProPartner> {
    this.assertOperatorCredential('createPartner');
    const email = (params.email ?? '').trim().toLowerCase();
    if (!email) {
      throw new ValidationError('email is required');
    }
    const name = (params.name ?? '').trim() || email;
    const query = `
      mutation CreatePartner($name: String, $email: String!, $phone: String, $avatar_url: String, $status: String, $commission_percent: Int) {
        createPartner(name: $name, email: $email, phone: $phone, avatar_url: $avatar_url, status: $status, commission_percent: $commission_percent) {
          ${ApitoClient.PARTNER_FIELDS}
        }
      }
    `;
    const variables: Record<string, unknown> = { name, email };
    if (params.phone !== undefined) variables.phone = params.phone.trim();
    if (params.avatarUrl !== undefined)
      variables.avatar_url = params.avatarUrl.trim();
    const status = (params.status ?? '').trim();
    if (status) variables.status = status;
    if (params.commissionPercent !== undefined) {
      variables.commission_percent = params.commissionPercent;
    }
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.createPartner as ProPartner | undefined;
    if (!row?.id) {
      throw new ValidationError('Invalid response format for createPartner');
    }
    return row;
  }

  async updatePartner(
    id: string,
    params: UpdatePartnerParams
  ): Promise<ProPartner> {
    this.assertOperatorCredential('updatePartner');
    const pid = (id ?? '').trim();
    if (!pid) {
      throw new ValidationError('id is required');
    }
    if (
      params.name === undefined &&
      params.email === undefined &&
      params.phone === undefined &&
      params.avatarUrl === undefined &&
      params.status === undefined &&
      params.commissionPercent === undefined
    ) {
      throw new ValidationError('at least one field must be provided');
    }
    const query = `
      mutation UpdatePartner($id: String!, $name: String, $email: String, $phone: String, $avatar_url: String, $status: String, $commission_percent: Int) {
        updatePartner(id: $id, name: $name, email: $email, phone: $phone, avatar_url: $avatar_url, status: $status, commission_percent: $commission_percent) {
          ${ApitoClient.PARTNER_FIELDS}
        }
      }
    `;
    const variables: Record<string, unknown> = { id: pid };
    if (params.name !== undefined) variables.name = params.name;
    if (params.email !== undefined) variables.email = params.email;
    if (params.phone !== undefined) variables.phone = params.phone.trim();
    if (params.avatarUrl !== undefined)
      variables.avatar_url = params.avatarUrl.trim();
    if (params.status !== undefined) variables.status = params.status;
    if (params.commissionPercent !== undefined) {
      variables.commission_percent = params.commissionPercent;
    }
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.updatePartner as ProPartner | undefined;
    if (!row?.id) {
      throw new ValidationError('Invalid response format for updatePartner');
    }
    return row;
  }

  async listPartnerProjectRates(params?: {
    partnerId?: string;
    projectId?: string;
  }): Promise<PartnerProjectRate[]> {
    this.assertOperatorCredential('listPartnerProjectRates');
    const query = `
      query ListPartnerProjectRates($partner_id: String, $project_id: String) {
        listPartnerProjectRates(partner_id: $partner_id, project_id: $project_id) {
          partner_id project_id organization_id commission_percent active
        }
      }
    `;
    const variables: Record<string, unknown> = {};
    const partnerId = (params?.partnerId ?? '').trim();
    const projectId = (params?.projectId ?? '').trim();
    if (partnerId) variables.partner_id = partnerId;
    if (projectId) variables.project_id = projectId;
    const response = await this.executeGraphQL(query, variables);
    const rows = response.data?.listPartnerProjectRates as
      PartnerProjectRate[] | undefined;
    return rows ?? [];
  }

  async upsertPartnerProjectRate(params: {
    partnerId: string;
    projectId: string;
    commissionPercent?: number;
    active?: boolean;
    clear?: boolean;
  }): Promise<PartnerProjectRate> {
    this.assertOperatorCredential('upsertPartnerProjectRate');
    const partnerId = (params.partnerId ?? '').trim();
    const projectId = (params.projectId ?? '').trim();
    if (!partnerId || !projectId) {
      throw new ValidationError('partnerId and projectId are required');
    }
    const query = `
      mutation UpsertPartnerProjectRate($partner_id: String!, $project_id: String!, $commission_percent: Int, $active: Boolean, $clear: Boolean) {
        upsertPartnerProjectRate(partner_id: $partner_id, project_id: $project_id, commission_percent: $commission_percent, active: $active, clear: $clear) {
          partner_id project_id organization_id commission_percent active
        }
      }
    `;
    const variables: Record<string, unknown> = {
      partner_id: partnerId,
      project_id: projectId,
      clear: Boolean(params.clear),
      active: Boolean(params.active),
    };
    if (params.commissionPercent !== undefined) {
      variables.commission_percent = params.commissionPercent;
    }
    const response = await this.executeGraphQL(query, variables);
    const row = response.data?.upsertPartnerProjectRate as
      PartnerProjectRate | undefined;
    if (!row?.partner_id) {
      throw new ValidationError(
        'Invalid response format for upsertPartnerProjectRate'
      );
    }
    return row;
  }

  /**
   * OSS hosted checkout. The body has no amount. The engine prices the product.
   */
  async beginHostedPayment(
    params: BeginHostedPaymentParams
  ): Promise<PaymentTransaction> {
    const projectId = params.projectId.trim();
    const provider = params.provider.trim();
    if (!projectId || !provider) {
      throw new ValidationError('projectId and provider are required');
    }
    const path = `/system/v1/payments/projects/${encodeURIComponent(projectId)}/providers/${encodeURIComponent(provider)}/checkout`;
    const body: Record<string, unknown> = {
      flow: (params.flow ?? 'one_time').trim() || 'one_time',
    };
    const productKey = params.productKey?.trim();
    if (productKey) body.product_key = productKey;
    const idempotencyKey = params.idempotencyKey?.trim();
    if (idempotencyKey) body.idempotency_key = idempotencyKey;
    const raw = await this.executeProjectPayment<Record<string, unknown>>(
      'POST',
      path,
      { jsonBody: body, projectId }
    );
    return parsePaymentTransaction(raw);
  }

  /**
   * Pro tenant checkout on `/secured/graphql`.
   * The signed-in app-user `ak_` session is the credential, same as `myProjectPlans`.
   * A login bootstrap key never reaches this field. The client does not send an amount.
   */
  async beginTenantHostedPayment(
    params: BeginTenantHostedPaymentParams
  ): Promise<PaymentTransaction> {
    const projectId = params.projectId.trim();
    const tenantId = params.tenantId.trim();
    const provider = params.provider.trim();
    if (!projectId || !tenantId || !provider) {
      throw new ValidationError('projectId, tenantId, and provider are required');
    }
    const reviewDecl = params.reviewPage ? ', $review_page: Boolean' : '';
    const reviewArg = params.reviewPage ? ', review_page: $review_page' : '';
    const returnURL = params.returnUrl?.trim() ?? '';
    const returnDecl = returnURL ? ', $return_url: String' : '';
    const returnArg = returnURL ? ', return_url: $return_url' : '';
    const customer = {
      customer_name: params.customerName?.trim() ?? '',
      customer_email: params.customerEmail?.trim() ?? '',
      customer_phone: params.customerPhone?.trim() ?? '',
      customer_address: params.customerAddress?.trim() ?? '',
    };
    const customerDecl = Object.entries(customer)
      .filter(([, value]) => value)
      .map(([key]) => `, $${key}: String`)
      .join('');
    const customerArg = Object.entries(customer)
      .filter(([, value]) => value)
      .map(([key]) => `, ${key}: $${key}`)
      .join('');
    const checkoutField = params.reviewPage ? 'checkout_url' : '';
    const query = `
      query BeginMyHostedPayment($provider: String!, $plan_tier: String, $product_key: String, $flow: String, $client_platform: String${reviewDecl}${returnDecl}${customerDecl}) {
        beginMyHostedPayment(provider: $provider, plan_tier: $plan_tier, product_key: $product_key, flow: $flow, client_platform: $client_platform${reviewArg}${returnArg}${customerArg}) {
          transaction_id
          redirect_url
          ${checkoutField}
          status
        }
      }
    `;
    const variables: Record<string, unknown> = {
      provider,
      flow: (params.flow ?? 'one_time').trim() || 'one_time',
    };
    const planTier = params.planTier?.trim();
    if (planTier) variables.plan_tier = planTier;
    const productKey = params.productKey?.trim();
    if (productKey) variables.product_key = productKey;
    const platform = params.clientPlatform?.trim();
    if (platform) variables.client_platform = platform;
    if (params.reviewPage) variables.review_page = true;
    if (returnURL) variables.return_url = returnURL;
    for (const [key, value] of Object.entries(customer)) {
      if (value) variables[key] = value;
    }
    const response = await this.executeGraphQL(query, variables, {
      projectId,
      tenantId,
    });
    return parsePaymentTransaction(response.data?.beginMyHostedPayment);
  }

  /**
   * Status of one checkout owned by the signed-in tenant.
   * Same auth plane as [beginTenantHostedPayment]: the app-user `ak_` session.
   */
  async getMyPaymentTransaction(params: {
    projectId: string;
    tenantId: string;
    transactionId: string;
  }): Promise<PaymentTransaction> {
    const projectId = params.projectId.trim();
    const tenantId = params.tenantId.trim();
    const transactionId = params.transactionId.trim();
    if (!projectId || !tenantId || !transactionId) {
      throw new ValidationError(
        'projectId, tenantId, and transactionId are required'
      );
    }
    const query = `
      query MyPaymentTransaction($transaction_id: String!) {
        myPaymentTransaction(transaction_id: $transaction_id) {
          transaction_id
          redirect_url
          status
        }
      }
    `;
    const response = await this.executeGraphQL(
      query,
      { transaction_id: transactionId },
      { projectId, tenantId }
    );
    return parsePaymentTransaction(response.data?.myPaymentTransaction);
  }

  /** OSS ledger read for one transaction. */
  async getPaymentTransaction(
    projectId: string,
    transactionId: string
  ): Promise<PaymentTransaction> {
    const pid = projectId.trim();
    const tid = transactionId.trim();
    if (!pid || !tid) {
      throw new ValidationError('projectId and transactionId are required');
    }
    const path = `/system/v1/payments/projects/${encodeURIComponent(pid)}/transactions/${encodeURIComponent(tid)}`;
    const raw = await this.executeProjectPayment<Record<string, unknown>>(
      'GET',
      path,
      { projectId: pid }
    );
    return parsePaymentTransaction(raw);
  }

  /** Verify a store purchase and upsert the tenant subscription ledger row. */
  async verifyProjectPayment(
    params: VerifyProjectPaymentParams
  ): Promise<ProjectTenantSubscription> {
    this.assertProjectPaymentCredential('verifyProjectPayment');
    const provider = params.provider?.trim() ?? '';
    if (!provider) {
      throw new ValidationError('provider is required');
    }
    const projectId = params.projectId.trim();
    const path = `/system/v1/project-payment/projects/${projectId}/providers/${provider}/verify`;
    const body: Record<string, unknown> = {
      tenant_id: params.tenantId,
      product_id: params.productId,
      purchase_token: params.purchaseToken,
      package_name: params.packageName,
    };
    const bc = params.billingContactUserId?.trim();
    if (bc) body.billing_contact_user_id = bc;
    return this.executeProjectPayment<ProjectTenantSubscription>('POST', path, {
      jsonBody: body,
      projectId,
      tenantId: params.tenantId,
    });
  }

  /** Latest subscription for a tenant (includes manage_url when the plugin provides one). */
  async getTenantSubscription(
    projectId: string,
    tenantId: string
  ): Promise<ProjectTenantSubscription> {
    const pid = projectId.trim();
    const tid = tenantId.trim();
    const path = `/system/v1/project-payment/projects/${pid}/tenants/${tid}/subscription`;
    return this.executeProjectPayment<ProjectTenantSubscription>('GET', path, {
      projectId: pid,
      tenantId: tid,
    });
  }

  /** Cancel via the payment plugin, then finalize the ledger. */
  private async cancelTenantSubscriptionRest(
    params: CancelTenantSubscriptionParams
  ): Promise<ProjectTenantSubscription> {
    const projectId = params.projectId.trim();
    const tenantId = params.tenantId.trim();
    const mode = (params.mode ?? 'cancel').trim() || 'cancel';
    const path = `/system/v1/project-payment/projects/${projectId}/subscriptions/cancel`;
    const body: Record<string, unknown> = {
      tenant_id: tenantId,
      mode,
    };
    const sid = params.subscriptionId?.trim();
    if (sid) body.subscription_id = sid;
    if (params.forceLedgerOnly) body.force_ledger_only = true;
    return this.executeProjectPayment<ProjectTenantSubscription>('POST', path, {
      jsonBody: body,
      projectId,
      tenantId,
    });
  }
}

/**
 * Factory function to create a new Apito client
 */
export function createClient(config: ClientConfig): ApitoClient {
  return new ApitoClient(config);
}
