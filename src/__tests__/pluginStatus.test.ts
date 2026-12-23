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

describe('getPluginStatus', () => {
  it('asks for one plugin in the client project', async () => {
    const { client, post } = operatorClient();
    const status = {
      plugin_id: 'hc-partner-plugin',
      project_id: 'project_a',
      title: 'Partner sales tools',
      version: '0.2.0',
      installed: true,
      running: true,
      activated: false,
    };
    post.mockResolvedValue({ data: { data: { pluginStatus: status } } });
    await expect(client.getPluginStatus(' hc-partner-plugin ')).resolves.toEqual(status);
    const body = post.mock.calls[0][1] as Body;
    expect(body.query).toContain('pluginStatus(plugin_id: $plugin_id)');
    expect(body.query).toContain('installed running activated');
    expect(body.variables).toEqual({ plugin_id: 'hc-partner-plugin' });
  });

  it('needs a plugin id', async () => {
    const { client } = operatorClient();
    await expect(client.getPluginStatus('  ')).rejects.toThrow('pluginId is required');
  });
});
