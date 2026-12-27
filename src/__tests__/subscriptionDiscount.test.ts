import { ApitoClient } from '../client';

describe('createTenantSubscription discount', () => {
  function client() {
    const c = new ApitoClient({ baseURL: 'http://localhost:5050/system/graphql', bearerToken: 'apt_test' });
    const post = jest.spyOn(
      (c as unknown as { httpClient: { post: jest.Mock } }).httpClient,
      'post'
    );
    post.mockResolvedValue({ data: { data: { createTenantSubscription: { id: 's1' } } } });
    return { c, post };
  }
  it('sends subscription_discount only when set', async () => {
    const { c, post } = client();
    await c.createTenantSubscription({ tenantId: 't1', planTier: 'pro', subscriptionDiscount: 300 });
    let body = post.mock.calls[0][1] as { query: string; variables: Record<string, unknown> };
    expect(body.query).toContain('$subscription_discount: Float');
    expect(body.query).toContain('subscription_discount: $subscription_discount');
    expect(body.variables.subscription_discount).toBe(300);

    await c.createTenantSubscription({ tenantId: 't1', planTier: 'pro' });
    body = post.mock.calls[1][1] as { query: string; variables: Record<string, unknown> };
    expect(body.query).not.toContain('subscription_discount');
  });
  it('refuses a negative discount', async () => {
    const { c } = client();
    await expect(
      c.createTenantSubscription({ tenantId: 't1', planTier: 'pro', subscriptionDiscount: -1 })
    ).rejects.toThrow('subscriptionDiscount');
  });
});
