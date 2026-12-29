import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('desktop cloud provider settings', () => {
  it('offers Atlas Cloud key storage alongside its provider status', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const { SettingsPage } = await import('./SettingsPage');
    const html = renderToStaticMarkup(<SettingsPage />);

    expect(html).toContain('Atlas Cloud');
    const atlasKeyInput = html.match(/<input[^>]*placeholder="Atlas Cloud API key"[^>]*>/)?.[0];
    expect(atlasKeyInput).toBeDefined();
    expect(atlasKeyInput).not.toContain('disabled');
    vi.unstubAllGlobals();
  });
});

/**
 * Plan point E (PC 1.4.0): the old Settings key section is one store with
 * the Cloud Models panel and "AI and connection" — the server's
 * connection settings (cloud-keys.env). Saving or removing a key there
 * goes through /v1/settings/connection, never through Tauri storage, so
 * removing the OpenRouter key here removes it everywhere.
 */
describe('the old key section uses the connection store', () => {
  const fetchMock = vi.fn<typeof fetch>();

  const STATE = {
    provider: 'openrouter',
    brain_model: 'openrouter/auto',
    api_base: '',
    providers: [
      {
        name: 'openrouter',
        key_name: 'OPENROUTER_API_KEY',
        key_set: true,
        key_masked: '...OR-KEY',
        default_model: '',
        recommended_model: '',
        base_url: '',
      },
    ],
    extra_keys: [
      {
        name: 'atlascloud',
        key_name: 'ATLASCLOUD_API_KEY',
        key_set: false,
        key_masked: '',
        base_url: '',
        default_model: '',
      },
    ],
    brains: [],
    vision: { provider: '', model: '' },
    slovak: true,
    gmail_address: '',
    gmail_password_set: false,
    gmail_password_masked: '',
    ollama: { host: '', reachable: false, models: [], fallback: '', vision_model: '' },
  };

  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => STATE,
    } as Response);
    globalThis.fetch = fetchMock;
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    // Even in the desktop app the provider keys must not use Tauri storage.
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('maps each provider env key to its connection provider (tool keys stay out)', async () => {
    const { connectionProviderForKey } = await import('./SettingsPage');
    expect(connectionProviderForKey('OPENAI_API_KEY')).toBe('openai');
    expect(connectionProviderForKey('ANTHROPIC_API_KEY')).toBe('claude');
    expect(connectionProviderForKey('GEMINI_API_KEY')).toBe('gemini');
    expect(connectionProviderForKey('OPENROUTER_API_KEY')).toBe('openrouter');
    expect(connectionProviderForKey('ATLASCLOUD_API_KEY')).toBe('atlascloud');
    expect(connectionProviderForKey('TAVILY_API_KEY')).toBeNull();
  });

  it('(c) saving a key in the old section posts to /v1/settings/connection', async () => {
    const { saveConnectionKey } = await import('./SettingsPage');
    await saveConnectionKey('OPENROUTER_API_KEY', 'sk-or-new');
    expect(fetchMock.mock.calls).toHaveLength(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/v1/settings/connection');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(String(init?.body));
    expect(body.api_key_provider).toBe('openrouter');
    expect(body.api_key).toBe('sk-or-new');
  });

  it('(c) removing a key in the old section clears it through the same endpoint', async () => {
    const { saveConnectionKey } = await import('./SettingsPage');
    await saveConnectionKey('OPENROUTER_API_KEY', '');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/v1/settings/connection');
    const body = JSON.parse(String(init?.body));
    expect(body.api_key_provider).toBe('openrouter');
    expect(body.api_key).toBe('');
  });

  it('(c) the Atlas key is saved as its own connection field', async () => {
    const { saveConnectionKey } = await import('./SettingsPage');
    await saveConnectionKey('ATLASCLOUD_API_KEY', 'atlas-1');
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body.atlascloud_api_key).toBe('atlas-1');
  });

  it('(c) key state is read back (masked) from the connection settings', async () => {
    const { connectionKeyEntry } = await import('./SettingsPage');
    const entry = await connectionKeyEntry('OPENROUTER_API_KEY');
    expect(entry?.key_set).toBe(true);
    expect(entry?.key_masked).toBe('...OR-KEY');
    expect(String(fetchMock.mock.calls[0][0])).toContain('/v1/settings/connection');
    const atlas = await connectionKeyEntry('ATLASCLOUD_API_KEY');
    expect(atlas?.key_set).toBe(false);
  });
});
