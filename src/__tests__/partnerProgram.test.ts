import { ApitoClient } from '../client';

function operatorClient() {
  const client = new ApitoClient({
    baseURL: 'http://localhost:5050/system/graphql',
    bearerToken: 'apt_test',
  });
  const post = jest.spyOn(
    (client as unknown as { httpClient: { post: jest.Mock } }).httpClient,
    'post'
  );
  return { client, post };
}

describe('partner program', () => {
  it('declares only the variables that were given, with GraphQL types', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { requestSubscriptionChange: { id: 'r1', status: 'pending' } } } });
    const req = await client.partnerProgram.requestChange({
      tenantId: 't1',
      kind: 'downgrade',
      reason: 'customer closed one branch',
      subscriptionId: 's1',
      toPlan: 'basic',
      toAmount: 800,
      currency: '  ',
    });
    expect(req.id).toBe('r1');
    const body = post.mock.calls[0][1] as { query: string; variables: Record<string, unknown> };
    expect(body.query).toContain('$tenant_id: String!');
    expect(body.query).toContain('$to_amount: Float');
    expect(body.query).not.toContain('currency');
    expect(body.variables).toEqual({
      tenant_id: 't1',
      kind: 'downgrade',
      reason: 'customer closed one branch',
      subscription_id: 's1',
      to_plan: 'basic',
      to_amount: 800,
    });
  });

  it('rejects a missing required argument before calling the engine', async () => {
    const { client, post } = operatorClient();
    await expect(client.partnerProgram.dashboard('  ')).rejects.toThrow('partner_id is required');
    expect(post).not.toHaveBeenCalled();
  });

  it('requires an operator credential', async () => {
    const client = new ApitoClient({ baseURL: 'http://localhost:5050/system/graphql', apiKey: 'ak_x' });
    await expect(client.partnerProgram.config()).rejects.toThrow('OPERATOR_CREDENTIAL_REQUIRED');
  });

  it('reads pages with items and total', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { listPartnerCommissions: { items: [{ id: 'c1' }], total: 1 } } } });
    const page = await client.partnerProgram.commissions({ partnerId: 'p1', status: 'accrued', limit: 50 });
    expect(page).toEqual({ items: [{ id: 'c1' }], total: 1 });
    const body = post.mock.calls[0][1] as { query: string };
    expect(body.query).toContain('$limit: Int');
    expect(body.query).toContain('{ items total }');
  });

  it('keeps empty strings when clearing tenant program dates', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { setTenantProgramStatus: { tenant_id: 't1' } } } });
    await client.partnerProgram.setTenantProgram({ tenantId: 't1', goLiveAt: '', partnerPaid: false });
    const body = post.mock.calls[0][1] as { variables: Record<string, unknown> };
    expect(body.variables).toEqual({ tenant_id: 't1', go_live_at: '', partner_paid: false });
  });
});

describe('tenant billing filters', () => {
  it('sends partner and charge-kind filters to listTenantInvoices', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { listTenantInvoices: { total: 0, invoices: [] } } } });
    await client.listTenantInvoices({ partnerId: 'p1', chargeKind: 'setup', status: 'paid', tenantId: 't1' });
    const body = post.mock.calls[0][1] as { query: string; variables: Record<string, unknown> };
    expect(body.variables).toEqual({ partner_id: 'p1', charge_kind: 'setup', status: 'paid', tenant_id: 't1' });
    expect(body.query).toContain('charge_kind months_covered refunded_at');
    expect(body.query).toContain('tenant_name plan_tier plan_name');
  });

  it('sends the agreed price and setup fee when subscribing', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { createTenantSubscription: { id: 's1' } } } });
    await client.createTenantSubscription({
      tenantId: 't1',
      planTier: 'basic',
      agreedMonthlyAmount: 800,
      setupAmount: 3000,
      billingIntervalMonths: 3,
    });
    const body = post.mock.calls[0][1] as { variables: Record<string, unknown> };
    expect(body.variables).toMatchObject({ agreed_monthly_amount: 800, setup_amount: 3000, billing_interval_months: 3 });
  });

  it('sends auto-renew settings on update', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { updateTenantSubscription: { id: 's1' } } } });
    await client.updateTenantSubscription({ subscriptionId: 's1', autoRenew: true, autoRenewInvoiceStatus: 'paid' });
    const body = post.mock.calls[0][1] as { variables: Record<string, unknown> };
    expect(body.variables).toEqual({ subscription_id: 's1', auto_renew: true, auto_renew_invoice_status: 'paid' });
  });
});
