import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The graphical setup section: it renders in Settings, and Save/Test call the
 * server endpoints that read and write cloud-keys.env (nothing is stored in
 * the browser).
 */

const fetchMock = vi.fn<typeof fetch>();

const STATE = {
  provider: 'nvidia',
  brain_model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
  api_base: '',
  providers: [
    {
      name: 'nvidia',
      key_name: 'NVIDIA_API_KEY',
      key_set: true,
      key_masked: '...M8K-',
      default_model: 'nvidia/nemotron-3.5-lightning-30b-a3b',
      recommended_model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      base_url: 'https://integrate.api.nvidia.com/v1',
    },
  ],
  slovak: true,
  gmail_address: '',
  gmail_password_set: false,
  gmail_password_masked: '',
  ollama: {
    host: '',
    reachable: true,
    models: [{ name: 'qwen3.5:4b', size_gb: 3.3, vision: true }],
    fallback: 'qwen3.5:4b',
    vision_model: 'qwen3.5:4b',
  },
};

beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
  vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => {},
    removeItem: () => {},
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as Response;
}

describe('AiConnectionSettings', () => {
  it('renders its loading state without a server', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const { AiConnectionSettings } = await import('./AiConnectionSettings');
    const html = renderToStaticMarkup(<AiConnectionSettings />);
    expect(html).toContain('Checking...');
  });

  it('appears as a section in Settings', async () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const { SettingsPage } = await import('../pages/SettingsPage');
    const html = renderToStaticMarkup(<SettingsPage />);
    expect(html).toContain('AI and connection');
    vi.unstubAllGlobals();
  });
});

describe('connection settings API', () => {
  it('reads the state from the server', async () => {
    fetchMock.mockResolvedValue(jsonResponse(STATE));
    const { getConnectionSettings } = await import('../lib/api');
    const state = await getConnectionSettings();
    expect(state.provider).toBe('nvidia');
    expect(fetchMock.mock.calls[0][0]).toContain('/v1/settings/connection');
  });

  it('Save posts the choices to the save endpoint', async () => {
    fetchMock.mockResolvedValue(jsonResponse(STATE));
    const { saveConnectionSettings } = await import('../lib/api');
    await saveConnectionSettings({
      provider: 'nvidia',
      api_key: 'nvapi-new',
      brain_model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      slovak: true,
      ollama_fallback: 'qwen3.5:4b',
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/v1/settings/connection');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(String(init?.body));
    expect(body.provider).toBe('nvidia');
    expect(body.api_key).toBe('nvapi-new');
    expect(body.slovak).toBe(true);
  });

  it('Test posts to the test endpoint and returns the verdict', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ ok: true, detail: 'The key works' }),
    );
    const { testConnectionKey } = await import('../lib/api');
    const r = await testConnectionKey({ provider: 'nvidia', api_key: 'nvapi-x' });
    expect(r.ok).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/v1/settings/connection/test',
    );
  });

  it('files a key for another provider without switching the brain', async () => {
    fetchMock.mockResolvedValue(jsonResponse(STATE));
    const { saveConnectionSettings } = await import('../lib/api');
    await saveConnectionSettings({
      api_key_provider: 'openai',
      api_key: 'sk-openai-1',
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.api_key_provider).toBe('openai');
    expect(body.api_key).toBe('sk-openai-1');
    expect(body.provider).toBeUndefined();
  });

  it('saves the Atlas Cloud key as its own field', async () => {
    fetchMock.mockResolvedValue(jsonResponse(STATE));
    const { saveConnectionSettings } = await import('../lib/api');
    await saveConnectionSettings({ atlascloud_api_key: 'atlas-1' });
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.atlascloud_api_key).toBe('atlas-1');
  });

  it('reads the OpenRouter catalog prices per token', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        data: [
          {
            id: 'anthropic/claude-sonnet-4.5',
            pricing: { prompt: '0.000003', completion: '0.000015' },
          },
          { id: 'x/free-thing:free', pricing: { prompt: '0', completion: '0' } },
          { id: 'x/no-price' },
        ],
      }),
    );
    const { fetchOpenRouterCatalog } = await import('../lib/api');
    const catalog = await fetchOpenRouterCatalog();
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      'https://openrouter.ai/api/v1/models',
    );
    expect(catalog['anthropic/claude-sonnet-4.5']).toEqual({
      prompt: 0.000003,
      completion: 0.000015,
    });
    expect(catalog['x/free-thing:free']).toEqual({ prompt: 0, completion: 0 });
    expect(catalog['x/no-price']).toBeUndefined();
  });
});
