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
  extra_keys: [],
  brains: [
    {
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      enabled: true,
      key_set: true,
      key_masked: '...M8K-',
      key_name: 'NVIDIA_API_KEY',
    },
    {
      provider: 'local',
      model: 'qwen3.5:4b',
      enabled: true,
      key_set: false,
      key_masked: '',
      key_name: '',
    },
  ],
  vision: { provider: '', model: '' },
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

describe('Pilot switches (PC 1.4.2)', () => {
  it('loads the pilot state from the settings response', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ ...STATE, pilot: { confirm: true, muted: true, watch: true } }),
    );
    const { getConnectionSettings } = await import('../lib/api');
    const state = await getConnectionSettings();
    expect(state.pilot).toEqual({ confirm: true, muted: true, watch: true });
    const { pilotFromSettings } = await import('./AiConnectionSettings');
    expect(pilotFromSettings(state)).toEqual({
      confirm: true,
      muted: true,
      watch: true,
    });
  });

  it('defaults all pilot switches to off when the field is missing', async () => {
    const { pilotFromSettings } = await import('./AiConnectionSettings');
    expect(pilotFromSettings(STATE as never)).toEqual({
      confirm: false,
      muted: false,
      watch: false,
    });
    expect(pilotFromSettings({ pilot: undefined })).toEqual({
      confirm: false,
      muted: false,
      watch: false,
    });
    // An older server's pilot field without `watch`: watching stays off.
    expect(pilotFromSettings({ pilot: { confirm: true, muted: true } })).toEqual({
      confirm: true,
      muted: true,
      watch: false,
    });
  });

  it('saves all pilot fields in the save payload', async () => {
    fetchMock.mockResolvedValue(jsonResponse(STATE));
    const { pilotSaveFields } = await import('./AiConnectionSettings');
    expect(pilotSaveFields(true, false)).toEqual({
      pilot_confirm: true,
      pilot_muted: false,
      pilot_watch: false,
    });
    expect(pilotSaveFields(false, false, true)).toEqual({
      pilot_confirm: false,
      pilot_muted: false,
      pilot_watch: true,
    });
    const { saveConnectionSettings } = await import('../lib/api');
    await saveConnectionSettings({ ...pilotSaveFields(true, true, true) });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/v1/settings/connection');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(String(init?.body));
    expect(body.pilot_confirm).toBe(true);
    expect(body.pilot_muted).toBe(true);
    expect(body.pilot_watch).toBe(true);
  });
});

describe('connection catalog and live apply (PC 1.2.2)', () => {
  it('reads the provider model catalog from the server', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        provider: 'nvidia',
        source: 'known',
        models: [
          {
            id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
            name: 'Nemotron 3.5 Super VL — vision, recommended',
            free: true,
            price_label: '',
          },
        ],
      }),
    );
    const { getConnectionModels } = await import('../lib/api');
    const catalog = await getConnectionModels('nvidia');
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      '/v1/settings/connection/models?provider=nvidia',
    );
    expect(catalog.source).toBe('known');
    expect(catalog.models[0].free).toBe(true);
  });

  it('a key test returns the model it belongs to and its measured time', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({
        ok: true,
        detail: 'The key works',
        model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
        ms: 812,
      }),
    );
    const { testConnectionKey } = await import('../lib/api');
    const r = await testConnectionKey({
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    });
    expect(r.model).toBe('nvidia/nemotron-3.5-super-vl-120b-a12b');
    expect(r.ms).toBe(812);
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.model).toBe('nvidia/nemotron-3.5-super-vl-120b-a12b');
  });

  it('reloads the cloud engine after a save — and never throws', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ reloaded: true }));
    const { reloadCloudEngine } = await import('../lib/api');
    await expect(reloadCloudEngine()).resolves.toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain('/v1/cloud/reload');
    expect(fetchMock.mock.calls[0][1]?.method).toBe('POST');

    fetchMock.mockRejectedValue(new Error('server down'));
    await expect(reloadCloudEngine()).resolves.toBe(false);
  });

  it('the save result carries what still needs a restart', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse({ ...STATE, restart_needed_for: ['voice'] }),
    );
    const { saveConnectionSettings } = await import('../lib/api');
    const saved = await saveConnectionSettings({ slovak: true });
    expect(saved.restart_needed_for).toEqual(['voice']);
  });
});
