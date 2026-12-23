import { ApitoClient } from '../client';

function operatorClient() {
  const client = new ApitoClient({
    baseURL: 'http://localhost:5050/system/graphql',
    bearerToken: 'apt_test',
    projectId: 'project_a',
  });
  const post = jest.spyOn(
    (client as unknown as { httpClient: { post: jest.Mock } }).httpClient,
    'post'
  );
  return { client, post };
}

type Body = { query: string; variables: Record<string, unknown> };

describe('billing purpose and price override', () => {
  it('creates a demo subscription and returns its purpose', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({
      data: { data: { createTenantSubscription: { id: 's1', billing_purpose: 'demo' } } },
    });
    const sub = await client.createTenantSubscription({
      tenantId: 't1',
      planTier: 'ultra',
      billingPurpose: 'demo',
    });
    expect(sub.billing_purpose).toBe('demo');
    const body = post.mock.calls[0][1] as Body;
    expect(body.variables.billing_purpose).toBe('demo');
    expect(body.query).toContain('billing_purpose');
  });

  it('sends the override reason on create and update', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { createTenantSubscription: { id: 's1' } } } });
    await client.createTenantSubscription({
      tenantId: 't1',
      planTier: 'ultra',
      customMonthlyAmount: 500,
      priceOverrideReason: ' launch customer ',
    });
    expect((post.mock.calls[0][1] as Body).variables.price_override_reason).toBe('launch customer');

    post.mockResolvedValue({ data: { data: { updateTenantSubscription: { id: 's1' } } } });
    await client.updateTenantSubscription({
      subscriptionId: 's1',
      customMonthlyAmount: 400,
      priceOverrideReason: 'hardship',
    });
    const update = post.mock.calls[1][1] as Body;
    expect(update.query).toContain('price_override_reason: $price_override_reason');
    expect(update.variables.price_override_reason).toBe('hardship');
  });

  it('filters subscribers by purpose', async () => {
    const { client, post } = operatorClient();
    post.mockResolvedValue({ data: { data: { listTenantSubscribers: { total: 0, subscriptions: [] } } } });
    await client.listTenantSubscribers({ payingOnly: false, billingPurpose: 'comp' });
    const body = post.mock.calls[0][1] as Body;
    expect(body.variables).toMatchObject({ paying_only: false, billing_purpose: 'comp' });
  });
});
