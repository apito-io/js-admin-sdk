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

type Body = { query: string; variables: Record<string, unknown> };

describe('plugin fields', () => {
  it('sends plugin fields and the custom price on subscription calls', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { createTenantSubscription: { id: 's1' } } } });
    await client.createTenantSubscription({
      tenantId: 't1',
      planTier: 'basic',
      replace: true,
      pluginFields: { 'hc-x': { seller: 's1', old: null } },
    });
    let body = post.mock.calls[0][1] as Body;
    expect(body.query).toContain('plugin_fields: $plugin_fields');
    expect(body.query).toContain('custom_monthly_amount custom_currency price_approval_id billing_purpose plugin_fields');
    expect(body.variables.plugin_fields).toEqual({ 'hc-x': { seller: 's1', old: null } });

    post.mockResolvedValue({ data: { data: { updateTenantSubscription: { id: 's1' } } } });
    await client.updateTenantSubscription({ subscriptionId: 's1', customMonthlyAmount: 900, customCurrency: ' bdt ' });
    body = post.mock.calls[1][1] as Body;
    expect(body.variables).toEqual({ subscription_id: 's1', custom_monthly_amount: 900, custom_currency: 'bdt' });
  });

  it('filters lists by a plugin field', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { listTenantSubscribers: { total: 0, subscriptions: [] } } } });
    await client.listTenantSubscribers({ pluginField: { plugin: 'hc-x', key: 'seller', value: ' s1 ' } });
    let body = post.mock.calls[0][1] as Body;
    expect(body.query).toContain('$plugin_field: PluginFieldFilter');
    expect(body.variables).toEqual({ plugin_field: { plugin: 'hc-x', key: 'seller', value: 's1' } });

    post.mockResolvedValue({ data: { data: { listTenantInvoices: { total: 0, invoices: [] } } } });
    await client.listTenantInvoices({ pluginField: { plugin: 'hc-x', key: 'seller' } });
    body = post.mock.calls[1][1] as Body;
    expect(body.variables).toEqual({ plugin_field: { plugin: 'hc-x', key: 'seller' } });

    post.mockResolvedValue({ data: { data: { searchTenants: { count: 0, tenants: [] } } } });
    await client.searchTenants('p1', 20, 0, '', 'active', { pluginField: { plugin: ' ', key: 'seller' } });
    body = post.mock.calls[2][1] as Body;
    expect(body.variables.plugin_field).toBeUndefined();
    expect(body.query).toContain('plugin_fields');
  });

  it('updates only plugin fields on a tenant', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { updateTenant: { id: 't1' } } } });
    await client.updateTenant('t1', { pluginFields: { 'hc-x': { seller: null } } });
    const body = post.mock.calls[0][1] as Body;
    expect(body.variables).toEqual({ tenant_id: 't1', plugin_fields: { 'hc-x': { seller: null } } });
  });
});
