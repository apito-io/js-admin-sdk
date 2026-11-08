import { deriveSystemAPIBaseURL, parsePaymentTransaction } from '../client';
import { ApitoClient } from '../client';
import { ApitoSubscriptionClient, applyModelChange } from '../subscription';
import type { SubscriptionSocket } from '../subscription';

describe('deriveSystemAPIBaseURL', () => {
  it('strips system graphql', () => {
    expect(deriveSystemAPIBaseURL('http://localhost:5050/system/graphql')).toBe(
      'http://localhost:5050'
    );
  });

  it('strips secured graphql', () => {
    expect(deriveSystemAPIBaseURL('http://localhost:5050/secured/graphql/')).toBe(
      'http://localhost:5050'
    );
  });
});

describe('hosted payment', () => {
  it('parses the secured checkout payload', () => {
    expect(
      parsePaymentTransaction({
        transaction_id: 'tx-1',
        redirect_url: 'https://eps.example/pay',
        status: 'pending',
      })
    ).toEqual({
      transaction_id: 'tx-1',
      redirect_url: 'https://eps.example/pay',
      status: 'pending',
    });
  });

  it('posts beginMyHostedPayment without an amount', async () => {
    const client = new ApitoClient({
      baseURL: 'http://localhost:5050/secured/graphql',
      bearerToken: 'staff-jwt',
      projectId: 'suchok_wb8ed',
      tenantId: 'tenant-1',
    });
    const post = jest
      .spyOn((client as unknown as { httpClient: { post: jest.Mock } }).httpClient, 'post')
      .mockResolvedValue({
        data: {
          data: {
            beginMyHostedPayment: {
              transaction_id: 'tx-1',
              redirect_url: 'https://eps.example/pay',
              status: 'pending',
            },
          },
        },
      });
    const tx = await client.beginTenantHostedPayment({
      projectId: 'suchok_wb8ed',
      tenantId: 'tenant-1',
      provider: 'eps',
      planTier: 'paid',
      clientPlatform: 'web',
    });
    const body = post.mock.calls[0][1] as { query: string; variables: Record<string, unknown> };
    expect(body.query).toContain('beginMyHostedPayment');
    expect(body.query).not.toContain('amount');
    expect(body.variables).toEqual({
      provider: 'eps',
      flow: 'one_time',
      plan_tier: 'paid',
      client_platform: 'web',
    });
    expect(tx.redirect_url).toBe('https://eps.example/pay');
  });

  it('asks for the review page and reads checkout_url', async () => {
    const client = new ApitoClient({
      baseURL: 'http://localhost:5050/secured/graphql',
      bearerToken: 'staff-jwt',
      projectId: 'rosna_v2_jpn6o',
      tenantId: 'tenant-1',
    });
    const post = jest
      .spyOn((client as unknown as { httpClient: { post: jest.Mock } }).httpClient, 'post')
      .mockResolvedValue({
        data: {
          data: {
            beginMyHostedPayment: {
              transaction_id: 'tx-review',
              checkout_url: 'https://engine.udbhabon.com/payment/eps/rosna_v2_jpn6o/tx-review',
              status: 'created',
            },
          },
        },
      });
    const tx = await client.beginTenantHostedPayment({
      projectId: 'rosna_v2_jpn6o',
      tenantId: 'tenant-1',
      provider: 'eps',
      planTier: 'ultra',
      clientPlatform: 'web',
      reviewPage: true,
      returnUrl: 'http://demo.localhost:3055/plans/return',
    });
    const body = post.mock.calls[0][1] as { query: string; variables: Record<string, unknown> };
    expect(body.variables.review_page).toBe(true);
    expect(body.variables.return_url).toBe('http://demo.localhost:3055/plans/return');
    expect(body.query).toContain('checkout_url');
    expect(tx.checkout_url).toBe(
      'https://engine.udbhabon.com/payment/eps/rosna_v2_jpn6o/tx-review'
    );
    expect(tx.redirect_url).toBeUndefined();
  });

  it('lets an ak_ app-user session start hosted checkout', async () => {
    const client = new ApitoClient({
      baseURL: 'http://localhost:5050/secured/graphql',
      bearerToken: 'ak_project_user_session',
      projectId: 'suchok_wb8ed',
      tenantId: 'tenant-1',
    });
    jest
      .spyOn((client as unknown as { httpClient: { post: jest.Mock } }).httpClient, 'post')
      .mockResolvedValue({
        data: {
          data: {
            beginMyHostedPayment: {
              transaction_id: 'tx-1',
              redirect_url: 'https://eps.example/pay',
              status: 'pending',
            },
          },
        },
      });
    await expect(
      client.beginTenantHostedPayment({
        projectId: 'suchok_wb8ed',
        tenantId: 'tenant-1',
        provider: 'eps',
        planTier: 'paid',
      })
    ).resolves.toMatchObject({ transaction_id: 'tx-1' });
  });

  it('reads myPaymentTransaction once', async () => {
    const client = new ApitoClient({
      baseURL: 'http://localhost:5050/secured/graphql',
      bearerToken: 'staff-jwt',
    });
    const post = jest
      .spyOn((client as unknown as { httpClient: { post: jest.Mock } }).httpClient, 'post')
      .mockResolvedValue({
        data: {
          data: {
            myPaymentTransaction: {
              transaction_id: 'tx-1',
              status: 'succeeded',
            },
          },
        },
      });
    const tx = await client.getMyPaymentTransaction({
      projectId: 'suchok_wb8ed',
      tenantId: 'tenant-1',
      transactionId: 'tx-1',
    });
    const body = post.mock.calls[0][1] as { query: string };
    expect(body.query).toContain('myPaymentTransaction');
    expect(tx.status).toBe('succeeded');
  });

  it('posts checkout without an amount', async () => {
    const client = new ApitoClient({
      baseURL: 'http://localhost:5050/system/graphql',
      bearerToken: 'staff-jwt',
    });
    const request = jest
      .spyOn((client as unknown as { httpClient: { request: jest.Mock } }).httpClient, 'request')
      .mockResolvedValue({
        data: { transaction_id: 'tx-2', status: 'pending', redirect_url: 'https://pay' },
      });
    await client.beginHostedPayment({
      projectId: 'project',
      provider: 'eps',
      productKey: 'paid',
    });
    const config = request.mock.calls[0][0] as { url: string; data: Record<string, unknown> };
    expect(config.url).toBe(
      'http://localhost:5050/system/v1/payments/projects/project/providers/eps/checkout'
    );
    expect(config.data).toEqual({ flow: 'one_time', product_key: 'paid' });
    expect(config.data).not.toHaveProperty('amount');
  });
});

describe('subscriptions', () => {
  it('uses the ticket subprotocol and yields one event', async () => {
    let socket: SubscriptionSocket & { sent: string[] } | undefined;
    const client = new ApitoSubscriptionClient({
      graphqlURL: 'http://localhost:5050/secured/graphql',
      issueTicket: async () => 'ticket-1',
      connect: (input) => {
        expect(input.url).toBe('ws://localhost:5050/secured/graphql/subscription');
        expect(input.protocols).toEqual(['graphql-transport-ws', 'apito-ticket.ticket-1']);
        socket = {
          sent: [],
          send(data: string) {
            this.sent.push(data);
          },
          close() {},
          onopen: null,
          onmessage: null,
          onclose: null,
          onerror: null,
        };
        return socket;
      },
    });
    const stream = client.subscribe('subscription { orderChanged { event id } }');
    const iterator = stream[Symbol.asyncIterator]();
    const pending = iterator.next();
    for (let i = 0; i < 20 && !socket; i += 1) {
      await Promise.resolve();
    }
    if (!socket) throw new Error('socket was not opened');
    socket.onopen?.();
    await Promise.resolve();
    socket.onmessage?.(JSON.stringify({ type: 'connection_ack' }));
    const subscribe = socket.sent.map((line) => JSON.parse(line) as { type: string });
    expect(subscribe.map((frame) => frame.type)).toEqual(['connection_init', 'subscribe']);
    socket.onmessage?.(
      JSON.stringify({
        type: 'next',
        id: '1',
        payload: { data: { orderChanged: { event: 'CREATED', id: 'row-1' } } },
      })
    );
    await expect(pending).resolves.toEqual({
      done: false,
      value: { orderChanged: { event: 'CREATED', id: 'row-1' } },
    });
    client.close();
  });

  it('applies created and deleted rows without a timer', () => {
    const created = applyModelChange(
      [],
      { event: 'CREATED', id: '1', node: { id: '1', name: 'A' } },
      (item: { id: string }) => item.id,
      (event) => (event.node as { id: string; name: string }) ?? null
    );
    expect(created).toEqual([{ id: '1', name: 'A' }]);
    const deleted = applyModelChange(
      created,
      { event: 'DELETED', id: '1', node: null },
      (item: { id: string }) => item.id,
      () => null
    );
    expect(deleted).toEqual([]);
  });
});
