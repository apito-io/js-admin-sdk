/**
 * Partner Program v4 — system GraphQL (Apito Pro). Requires an apt_ operator token or console session
 * on an Enterprise workspace. The engine owns commission, slots, payouts, and price governance;
 * apps (e.g. Console admin) are thin UIs over these calls.
 */
import { ValidationError } from './types';
import type { GraphQLResponse } from './types';

type Exec = (
  query: string,
  variables?: Record<string, any>,
  options?: { projectId?: string; tenantId?: string }
) => Promise<GraphQLResponse>;

export interface PartnerBand {
  name: string;
  from_slot: number;
  monthly_percent: number;
  setup_percent: number;
}

export interface PartnerProductRule {
  project_id: string;
  label?: string;
  currency?: string;
  min_monthly_price: number;
  setup_floor: number;
  min_setup_total: number;
  /** 0 = no review level. */
  price_review_level: number;
}

export interface PartnerTargetConfig {
  month3_min: number;
  month6_min: number;
  month6_extension_min: number;
  month9_min: number;
  quarterly_new_min: number;
  active_floor: number;
  improvement_plan_days: number;
  reserved_zone_months: number;
}

export interface PartnerProgramConfig {
  organization_id?: string;
  enabled: boolean;
  /** RFC3339. Invoices paid before it earn nothing through the program. */
  effective_from?: string;
  bands: PartnerBand[];
  holdback_first_percent: number;
  clawback_full_months: number;
  clawback_partial_months: number;
  clawback_partial_percent: number;
  commission_base: 'gross';
  prepaid_mode: 'monthly' | 'upfront';
  lead_lock_days: number;
  lead_demo_extension_days: number;
  targets: PartnerTargetConfig;
  product_rules: PartnerProductRule[];
  updated_at?: string;
  updated_by?: string;
}

export interface PartnerCommission {
  id: string;
  partner_id: string;
  project_id?: string;
  tenant_id?: string;
  subscription_id?: string;
  invoice_id?: string;
  /** monthly | setup_first | setup_holdback | clawback | reversal | adjustment | legacy_import */
  entry_type: string;
  /** scheduled | held | accrued | in_payout | paid | void | forfeited */
  status: string;
  period?: string;
  accrue_on?: string;
  release_on?: string;
  base_amount: number;
  currency?: string;
  percent: number;
  slot?: number;
  band?: string;
  partner_amount: number;
  related_id?: string;
  payout_id?: string;
  note?: string;
  created_by?: string;
  created_at?: string;
}

export interface PartnerPayout {
  id: string;
  partner_id: string;
  period_start?: string;
  period_end?: string;
  amount: number;
  currency?: string;
  entry_count: number;
  /** pending | approved | paid | reversed */
  status: string;
  method?: string;
  reference?: string;
  proof_note?: string;
  created_by?: string;
  approved_by?: string;
  paid_at?: string;
  created_at?: string;
}

export interface PartnerSlot {
  partner_id: string;
  period: string;
  project_id: string;
  tenant_id: string;
  slot: number;
  band: string;
  go_live_at?: string;
}

export interface PartnerTenantProgram {
  project_id: string;
  tenant_id: string;
  partner_id?: string;
  zone_code?: string;
  go_live_at?: string;
  go_live_slot?: number;
  welcome_call_at?: string;
  /** '' (auto) | qualified | disqualified */
  qualification?: string;
  disqualify_reason?: string;
  partner_paid: boolean;
  stopped_at?: string;
  lead_id?: string;
}

export interface SubscriptionChangeRequest {
  id: string;
  project_id: string;
  tenant_id: string;
  subscription_id?: string;
  partner_id?: string;
  /** upgrade | downgrade | price_change | below_minimum | cancel */
  kind: string;
  from_plan?: string;
  to_plan?: string;
  from_amount: number;
  to_amount: number;
  to_setup_amount: number;
  currency?: string;
  reason?: string;
  customer_agreement_ref?: string;
  requested_by?: string;
  /** pending | approved | rejected */
  status: string;
  decided_by?: string;
  decided_at?: string;
  decision_note?: string;
  applied_at?: string;
  consumed_at?: string;
  created_at?: string;
}

export interface PartnerCustomerLead {
  id: string;
  project_id: string;
  partner_id: string;
  business_name: string;
  owner_name?: string;
  owner_phone: string;
  zone_code?: string;
  /** registered | demo_logged | converted | expired | rejected */
  status: string;
  registered_at: string;
  lock_expires_at?: string;
  demo_logged_at?: string;
  converted_tenant_id?: string;
  notes?: string;
}

export interface PartnerZone {
  zone_code: string;
  zone_name?: string;
  partner_id?: string;
  /** reserved | exclusive | open */
  status: string;
  reserved_until?: string;
  exclusive_since?: string;
  notes?: string;
}

export interface PartnerTargetReview {
  id: string;
  partner_id: string;
  checkpoint: string;
  due_at: string;
  required: number;
  achieved: number;
  active_count: number;
  suggested: string;
  /** pending | decided */
  status: string;
  decision?: string;
  decided_by?: string;
  decided_at?: string;
  note?: string;
  improvement_plan_until?: string;
}

export interface PartnerProgramMember {
  partner_id: string;
  /** probation | active | service_only | terminated */
  program_status?: string;
  certified_at?: string;
  terminated_at?: string;
  termination_cause?: string;
  improvement_plan_until?: string;
  notes?: string;
}

export interface PartnerDashboard {
  partner_id: string;
  partner_name: string;
  program_enabled: boolean;
  member?: PartnerProgramMember | null;
  period: string;
  level: string;
  filled_slots: number;
  next_band?: string;
  slots_to_next_band: number;
  slots: PartnerSlot[] | null;
  customers: number;
  qualified: number;
  pending_onboarding: number;
  stopped: number;
  mrr: number;
  currency: string;
  totals: {
    /** Estimate of future prepaid months at the current level. */
    scheduled: number;
    held: number;
    payable: number;
    in_payout: number;
    paid: number;
    clawbacks: number;
    forfeited: number;
    earned: number;
    /** Accrued + in payout + paid with an accrue date in this UTC calendar month / year. */
    earned_this_month?: number;
    earned_this_year?: number;
  };
  paid_live_by_month: { period: string; count: number }[] | null;
  paid_live_active: number;
  requests: {
    pending: number;
    upgrades: number;
    downgrades: number;
    price_changes: number;
    cancels: number;
    below_minimum: number;
  };
  active_leads: number;
  converted_leads: number;
  zones: PartnerZone[] | null;
  pending_reviews: PartnerTargetReview[] | null;
  missing_rule_warnings?: string[];
  /** Monthly commission percent now: the partner's own % (rate_source "partner") or their band ("band"). */
  rate_percent?: number;
  rate_source?: 'partner' | 'band';
  /** The partner's customers' invoices (independent of the program switch). Engines before v2.7.15 omit it. */
  sales?: PartnerSales | null;
}

/** One invoice row in the partner dashboard lists. */
export interface PartnerSalesInvoice {
  id: string;
  project_id: string;
  label?: string;
  tenant_id: string;
  tenant_name?: string;
  amount: number;
  currency?: string;
  status: string;
  charge_kind: string;
  provider?: string;
  issued_at?: string;
  paid_at?: string;
}

/**
 * What a partner's customers paid and owe. "Collected" = paid revenue invoices by paid date (cash in);
 * "billed" = paid or open revenue invoices by issue date. Refunded and void invoices count in neither.
 */
export interface PartnerSales {
  currency: string;
  collected_this_month: number;
  collected_this_year: number;
  collected_all_time: number;
  payments_this_month: number;
  billed_this_month: number;
  billed_this_year: number;
  dues: number;
  due_invoices: number;
  oldest_due_at?: string;
  customers: number;
  active_customers: number;
  /** Last 12 UTC months, oldest first. */
  by_month: { period: string; collected: number; billed: number; payments: number }[];
  by_product: { project_id: string; label?: string; customers: number; collected_this_month: number; collected_this_year: number; dues: number }[];
  /** Last 20 paid invoices, newest first. */
  recent_payments: PartnerSalesInvoice[];
  /** Every open (issued) invoice, oldest first. */
  open_invoices: PartnerSalesInvoice[];
}

export interface PartnerSummary {
  partner_id: string;
  partner_name: string;
  program_status: string;
  level: string;
  filled_slots: number;
  qualified: number;
  paid_live_active: number;
  mrr: number;
  earned: number;
  payable: number;
  clawbacks: number;
  downgrades: number;
  cancels: number;
  pending_requests: number;
  pending_reviews: number;
  rate_percent?: number;
  collected_this_month?: number;
  collected_this_year?: number;
  dues?: number;
}

export interface DealCheck {
  ok: boolean;
  error?: string;
  applies?: boolean;
  needs_review?: boolean;
  violations?: { field: string; minimum: number; given: number }[] | null;
  rule?: PartnerProductRule | null;
}

export interface InvoicePaymentLink {
  transaction_id: string;
  /** Share this with the customer (engine review page, then the provider). */
  checkout_url: string;
  redirect_url?: string;
  status: string;
  invoice_id: string;
  amount: number;
  currency: string;
}

export interface Page<T> {
  items: T[];
  total: number;
}

type Args = Record<string, string | number | boolean | undefined | null | object>;

function clean(args: Args): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined || v === null) continue;
    if (typeof v === 'string') {
      const t = v.trim();
      if (t === '') continue;
      out[k] = t;
      continue;
    }
    out[k] = v;
  }
  return out;
}

function gqlType(v: unknown, key: string, required: Set<string>): string {
  let t: string;
  if (typeof v === 'boolean') t = 'Boolean';
  else if (typeof v === 'number') t = Number.isInteger(v) && (key === 'limit' || key === 'offset') ? 'Int' : 'Float';
  else if (typeof v === 'object') t = 'JSON';
  else t = 'String';
  return required.has(key) ? `${t}!` : t;
}

/** Partner Program v4 operations. Get it from `client.partnerProgram`. */
export class PartnerProgramClient {
  constructor(
    private readonly exec: Exec,
    private readonly assertOperator: (operation: string) => void
  ) {}

  private async call<T>(
    kind: 'query' | 'mutation',
    op: string,
    args: Args = {},
    opts: { required?: string[]; selection?: string } = {}
  ): Promise<T> {
    this.assertOperator(op);
    const vars = clean(args);
    const required = new Set(opts.required ?? []);
    for (const r of required) {
      if (vars[r] === undefined) throw new ValidationError(`${r} is required`);
    }
    const keys = Object.keys(vars);
    const decl = keys.length ? `(${keys.map((k) => `$${k}: ${gqlType(vars[k], k, required)}`).join(', ')})` : '';
    const pass = keys.length ? `(${keys.map((k) => `${k}: $${k}`).join(', ')})` : '';
    const sel = opts.selection ? ` { ${opts.selection} }` : '';
    const query = `${kind} PP_${op}${decl} { ${op}${pass}${sel} }`;
    const res = await this.exec(query, vars);
    return (res.data?.[op] ?? null) as T;
  }

  private page<T>(op: string, args: Args): Promise<Page<T>> {
    return this.call<{ items: T[] | null; total: number }>('query', op, args, { selection: 'items total' }).then((p) => ({
      items: p?.items ?? [],
      total: p?.total ?? 0,
    }));
  }

  // ── Config and dashboards ─────────────────────────────

  config(): Promise<PartnerProgramConfig> {
    return this.call('query', 'partnerProgramConfig');
  }

  /** Founder/console only in practice (edited in the Apito console). */
  updateConfig(config: PartnerProgramConfig): Promise<PartnerProgramConfig> {
    return this.call('mutation', 'updatePartnerProgramConfig', { config }, { required: ['config'] });
  }

  dashboard(partnerId: string, range?: { from?: string; to?: string }): Promise<PartnerDashboard> {
    return this.call('query', 'partnerDashboard', { partner_id: partnerId, from: range?.from, to: range?.to }, { required: ['partner_id'] });
  }

  overview(range?: { from?: string; to?: string }): Promise<PartnerSummary[]> {
    return this.call<PartnerSummary[] | null>('query', 'partnerProgramOverview', { from: range?.from, to: range?.to }).then((r) => r ?? []);
  }

  checkDeal(params: {
    tenantId: string;
    partnerId: string;
    agreedMonthlyAmount?: number;
    setupAmount?: number;
    priceApprovalId?: string;
  }): Promise<DealCheck> {
    return this.call('query', 'checkPartnerDeal', {
      tenant_id: params.tenantId,
      partner_id: params.partnerId,
      agreed_monthly_amount: params.agreedMonthlyAmount,
      setup_amount: params.setupAmount,
      price_approval_id: params.priceApprovalId,
    }, { required: ['tenant_id', 'partner_id'] });
  }

  // ── Ledger and payouts ────────────────────────────────

  commissions(params: {
    partnerId?: string;
    projectId?: string;
    tenantId?: string;
    invoiceId?: string;
    payoutId?: string;
    status?: string;
    entryType?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<Page<PartnerCommission>> {
    return this.page('listPartnerCommissions', {
      partner_id: params.partnerId,
      project_id: params.projectId,
      tenant_id: params.tenantId,
      invoice_id: params.invoiceId,
      payout_id: params.payoutId,
      status: params.status,
      entry_type: params.entryType,
      limit: params.limit,
      offset: params.offset,
    });
  }

  payouts(params: { partnerId?: string; limit?: number; offset?: number } = {}): Promise<Page<PartnerPayout>> {
    return this.page('listPartnerPayouts', { partner_id: params.partnerId, limit: params.limit, offset: params.offset });
  }

  /** Claims accrued rows up to periodEnd into one payout per currency. */
  createPayout(partnerId: string, opts: { periodEnd?: string; actor?: string } = {}): Promise<PartnerPayout[]> {
    return this.call('mutation', 'createPartnerPayout', { partner_id: partnerId, period_end: opts.periodEnd, actor: opts.actor }, { required: ['partner_id'] });
  }

  /** pending → approved → paid (needs reference); pending/approved → reversed. */
  setPayoutStatus(params: {
    id: string;
    status: 'approved' | 'paid' | 'reversed' | 'pending';
    method?: string;
    reference?: string;
    proofNote?: string;
    actor?: string;
  }): Promise<PartnerPayout> {
    return this.call('mutation', 'setPartnerPayoutStatus', {
      id: params.id,
      status: params.status,
      method: params.method,
      reference: params.reference,
      proof_note: params.proofNote,
      actor: params.actor,
    }, { required: ['id', 'status'] });
  }

  adjust(params: {
    partnerId: string;
    amount: number;
    note: string;
    currency?: string;
    entryType?: 'adjustment' | 'legacy_import';
    key?: string;
    actor?: string;
  }): Promise<PartnerCommission> {
    return this.call('mutation', 'adjustPartnerCommission', {
      partner_id: params.partnerId,
      amount: params.amount,
      note: params.note,
      currency: params.currency,
      entry_type: params.entryType,
      key: params.key,
      actor: params.actor,
    }, { required: ['partner_id', 'amount', 'note'] });
  }

  // ── Slots, customers, members ─────────────────────────

  slots(params: { partnerId?: string; period?: string } = {}): Promise<PartnerSlot[]> {
    return this.call<PartnerSlot[] | null>('query', 'listPartnerSlots', { partner_id: params.partnerId, period: params.period }).then((r) => r ?? []);
  }

  tenantPrograms(params: { partnerId?: string; projectId?: string } = {}): Promise<PartnerTenantProgram[]> {
    return this.call<PartnerTenantProgram[] | null>('query', 'listPartnerTenantPrograms', { partner_id: params.partnerId, project_id: params.projectId }).then((r) => r ?? []);
  }

  /** Founder: go-live, welcome call, qualification, partner-paid, zone. Pass '' to clear a date. */
  setTenantProgram(params: {
    tenantId: string;
    goLiveAt?: string;
    welcomeCallAt?: string;
    qualification?: '' | 'qualified' | 'disqualified';
    disqualifyReason?: string;
    partnerPaid?: boolean;
    zoneCode?: string;
  }): Promise<PartnerTenantProgram> {
    // Empty strings are meaningful here (clear), so they bypass clean().
    this.assertOperator('setTenantProgramStatus');
    const vars: Record<string, unknown> = { tenant_id: params.tenantId };
    const decl: string[] = ['$tenant_id: String!'];
    const pass: string[] = ['tenant_id: $tenant_id'];
    const add = (k: string, v: unknown, t: string) => {
      if (v === undefined) return;
      vars[k] = v;
      decl.push(`$${k}: ${t}`);
      pass.push(`${k}: $${k}`);
    };
    add('go_live_at', params.goLiveAt, 'String');
    add('welcome_call_at', params.welcomeCallAt, 'String');
    add('qualification', params.qualification, 'String');
    add('disqualify_reason', params.disqualifyReason, 'String');
    add('partner_paid', params.partnerPaid, 'Boolean');
    add('zone_code', params.zoneCode, 'String');
    if (!(params.tenantId ?? '').trim()) throw new ValidationError('tenantId is required');
    return this.exec(
      `mutation PP_setTenantProgramStatus(${decl.join(', ')}) { setTenantProgramStatus(${pass.join(', ')}) }`,
      vars
    ).then((r) => r.data?.setTenantProgramStatus as PartnerTenantProgram);
  }

  members(): Promise<PartnerProgramMember[]> {
    return this.call<PartnerProgramMember[] | null>('query', 'listPartnerProgramMembers').then((r) => r ?? []);
  }

  setMember(params: { partnerId: string; status?: 'probation' | 'active' | 'service_only'; certifiedAt?: string; notes?: string }): Promise<PartnerProgramMember> {
    return this.call('mutation', 'setPartnerProgramMember', {
      partner_id: params.partnerId,
      status: params.status,
      certified_at: params.certifiedAt,
      notes: params.notes,
    }, { required: ['partner_id'] });
  }

  /** for_cause forfeits unpaid commission; without_cause stops the monthly share at the removal date. */
  terminate(params: { partnerId: string; cause: 'for_cause' | 'without_cause'; at?: string; note?: string }): Promise<PartnerProgramMember> {
    return this.call('mutation', 'terminatePartner', { partner_id: params.partnerId, cause: params.cause, at: params.at, note: params.note }, { required: ['partner_id', 'cause'] });
  }

  // ── Change requests (price lock) ──────────────────────

  changeRequests(params: {
    partnerId?: string;
    projectId?: string;
    tenantId?: string;
    subscriptionId?: string;
    status?: string;
    kind?: string;
    limit?: number;
    offset?: number;
  } = {}): Promise<Page<SubscriptionChangeRequest>> {
    return this.page('listSubscriptionChangeRequests', {
      partner_id: params.partnerId,
      project_id: params.projectId,
      tenant_id: params.tenantId,
      subscription_id: params.subscriptionId,
      status: params.status,
      kind: params.kind,
      limit: params.limit,
      offset: params.offset,
    });
  }

  requestChange(params: {
    tenantId: string;
    kind: 'upgrade' | 'downgrade' | 'price_change' | 'below_minimum' | 'cancel';
    reason: string;
    subscriptionId?: string;
    partnerId?: string;
    toPlan?: string;
    toAmount?: number;
    toSetupAmount?: number;
    currency?: string;
    customerAgreementRef?: string;
    actor?: string;
  }): Promise<SubscriptionChangeRequest> {
    return this.call('mutation', 'requestSubscriptionChange', {
      tenant_id: params.tenantId,
      kind: params.kind,
      reason: params.reason,
      subscription_id: params.subscriptionId,
      partner_id: params.partnerId,
      to_plan: params.toPlan,
      to_amount: params.toAmount,
      to_setup_amount: params.toSetupAmount,
      currency: params.currency,
      customer_agreement_ref: params.customerAgreementRef,
      actor: params.actor,
    }, { required: ['tenant_id', 'kind', 'reason'] });
  }

  /** Founder decision. An approved plan, price, or cancel change is applied by the engine. */
  decideChange(params: { id: string; approve: boolean; note?: string; actor?: string }): Promise<SubscriptionChangeRequest> {
    return this.call('mutation', 'decideSubscriptionChange', { id: params.id, approve: params.approve, note: params.note, actor: params.actor }, { required: ['id', 'approve'] });
  }

  // ── Leads, zones, target reviews ──────────────────────

  leads(params: { partnerId?: string; projectId?: string; status?: string; ownerPhone?: string; zoneCode?: string; limit?: number; offset?: number } = {}): Promise<Page<PartnerCustomerLead>> {
    return this.page('listPartnerCustomerLeads', {
      partner_id: params.partnerId,
      project_id: params.projectId,
      status: params.status,
      owner_phone: params.ownerPhone,
      zone_code: params.zoneCode,
      limit: params.limit,
      offset: params.offset,
    });
  }

  registerLead(params: { partnerId: string; businessName: string; ownerPhone: string; ownerName?: string; zoneCode?: string; notes?: string; actor?: string }): Promise<PartnerCustomerLead> {
    return this.call('mutation', 'registerPartnerLead', {
      partner_id: params.partnerId,
      business_name: params.businessName,
      owner_phone: params.ownerPhone,
      owner_name: params.ownerName,
      zone_code: params.zoneCode,
      notes: params.notes,
      actor: params.actor,
    }, { required: ['partner_id', 'business_name', 'owner_phone'] });
  }

  updateLead(params: { id: string; action: 'log_demo' | 'convert' | 'reject'; tenantId?: string; note?: string }): Promise<PartnerCustomerLead> {
    return this.call('mutation', 'updatePartnerLead', { id: params.id, action: params.action, tenant_id: params.tenantId, note: params.note }, { required: ['id', 'action'] });
  }

  zones(partnerId?: string): Promise<PartnerZone[]> {
    return this.call<PartnerZone[] | null>('query', 'listPartnerZones', { partner_id: partnerId }).then((r) => r ?? []);
  }

  setZone(params: { zoneCode: string; status: 'reserved' | 'exclusive' | 'open'; partnerId?: string; zoneName?: string; reservedUntil?: string; notes?: string }): Promise<PartnerZone> {
    return this.call('mutation', 'setPartnerZone', {
      zone_code: params.zoneCode,
      status: params.status,
      partner_id: params.partnerId,
      zone_name: params.zoneName,
      reserved_until: params.reservedUntil,
      notes: params.notes,
    }, { required: ['zone_code', 'status'] });
  }

  deleteZone(zoneCode: string): Promise<boolean> {
    return this.call('mutation', 'deletePartnerZone', { zone_code: zoneCode }, { required: ['zone_code'] });
  }

  targetReviews(params: { partnerId?: string; status?: 'pending' | 'decided' } = {}): Promise<PartnerTargetReview[]> {
    return this.call<PartnerTargetReview[] | null>('query', 'listPartnerTargetReviews', { partner_id: params.partnerId, status: params.status }).then((r) => r ?? []);
  }

  decideTargetReview(params: {
    id: string;
    decision: 'pass' | 'warning' | 'extend' | 'end' | 'grant_exclusivity' | 'lose_exclusivity' | 'service_only';
    note?: string;
    actor?: string;
  }): Promise<PartnerTargetReview> {
    return this.call('mutation', 'decidePartnerTargetReview', { id: params.id, decision: params.decision, note: params.note, actor: params.actor }, { required: ['id', 'decision'] });
  }

  /**
   * Runs the hourly cycle now (slots, due months, clawbacks, leads, reviews, reconcile). The reconcile records
   * commission for every paid invoice since the config's effective_from that has none yet (e.g. paid while the
   * program was off), so call it after switching the program on or adding a price rule.
   */
  runCycle(): Promise<Record<string, number>> {
    return this.call('mutation', 'runPartnerProgramCycle');
  }

  // ── Payment link ──────────────────────────────────────

  /** Hosted payment link (e.g. EPS) for an issued invoice. Paying it marks that invoice paid. */
  invoicePaymentLink(params: { invoiceId: string; provider: string; returnUrl?: string }): Promise<InvoicePaymentLink> {
    return this.call('mutation', 'createTenantInvoicePaymentLink', {
      invoice_id: params.invoiceId,
      provider: params.provider,
      return_url: params.returnUrl,
    }, { required: ['invoice_id', 'provider'] });
  }
}
