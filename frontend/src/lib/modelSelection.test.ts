import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Plan point E (PC 1.4.0): a cloud model picked in the palette is never
 * preloaded through Ollama (that was the "Preload failed: 404" for every
 * NVIDIA/Google/BigCode catalog model) — it becomes the brain through
 * the connection settings. Only a real locally installed Ollama model
 * preloads.
 */

const fetchMock = vi.fn<typeof fetch>();

const STATE = {
  provider: 'openai',
  brain_model: 'gpt-4o',
  api_base: '',
  providers: [
    {
      name: 'nvidia',
      key_name: 'NVIDIA_API_KEY',
      key_set: true,
      key_masked: '...M8K-',
      default_model: '',
      recommended_model: '',
      base_url: '',
    },
    {
      name: 'gemini',
      key_name: 'GEMINI_API_KEY',
      key_set: true,
      key_masked: '...GEM-',
      default_model: '',
      recommended_model: '',
      base_url: '',
    },
  ],
  extra_keys: [],
  brains: [
    {
      provider: 'openai',
      model: 'gpt-4o',
      enabled: true,
      key_set: true,
      key_masked: '...OAI-',
      key_name: 'OPENAI_API_KEY',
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

function jsonResponse(body: unknown) {
  return { ok: true, status: 200, json: async () => body } as Response;
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: any) => {
    if (String(url).includes('11434')) return jsonResponse({});
    return jsonResponse(STATE);
  });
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

const ollamaCalls = () =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes('11434'));

const connectionPosts = () =>
  fetchMock.mock.calls.filter(
    ([url, init]) =>
      String(url).includes('/v1/settings/connection') && init?.method === 'POST',
  );

describe('classifyModelSelection', () => {
  it('treats every provider catalog model as cloud, whatever its name', async () => {
    const { classifyModelSelection } = await import('./modelSelection');
    for (const [id, provider] of [
      ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'nvidia'],
      ['google/gemma-3-4b-it', 'gemini'],
      ['nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', 'nvidia'],
      ['bigcode/starcoder2-15b', 'openrouter'],
    ] as const) {
      const sel = classifyModelSelection(id, {
        catalogProviders: { [id]: provider },
        localModelIds: ['qwen3.5:4b'],
      });
      expect(sel).toEqual({ kind: 'cloud', modelId: id, provider });
    }
  });

  it('treats a locally installed model as local even if its name resembles a cloud prefix', async () => {
    const { classifyModelSelection } = await import('./modelSelection');
    expect(
      classifyModelSelection('gpt-oss:20b', { localModelIds: ['gpt-oss:20b'] }),
    ).toEqual({ kind: 'local', modelId: 'gpt-oss:20b' });
  });

  it('treats an unknown model that is not installed locally as cloud', async () => {
    const { classifyModelSelection } = await import('./modelSelection');
    const sel = classifyModelSelection('some/new-model', {
      localModelIds: ['qwen3.5:4b'],
    });
    expect(sel.kind).toBe('cloud');
  });
});

describe('applyModelSelection', () => {
  it('(a) a cloud pick never calls the Ollama preload and sets the brain via the connection API', async () => {
    const { applyModelSelection } = await import('./modelSelection');
    const outcome = await applyModelSelection({
      modelId: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      provider: 'nvidia',
    });
    expect(outcome).toEqual({ kind: 'cloud', provider: 'nvidia', brainSaved: true });
    expect(ollamaCalls()).toHaveLength(0);
    const posts = connectionPosts();
    expect(posts).toHaveLength(1);
    const body = JSON.parse(String(posts[0][1]?.body));
    expect(body.brains[0]).toEqual({
      provider: 'nvidia',
      model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      enabled: true,
    });
    // The previous first brain is demoted, not deleted.
    expect(body.brains[1]).toEqual({
      provider: 'openai',
      model: 'gpt-4o',
      enabled: true,
    });
  });

  it('(a2) a catalog pick without an explicit group still routes by its catalog provider', async () => {
    const { applyModelSelection } = await import('./modelSelection');
    const outcome = await applyModelSelection({
      modelId: 'google/gemma-3-4b-it',
      catalogProviders: { 'google/gemma-3-4b-it': 'gemini' },
      localModelIds: ['qwen3.5:4b'],
    });
    expect(outcome.kind).toBe('cloud');
    expect(outcome.brainSaved).toBe(true);
    expect(ollamaCalls()).toHaveLength(0);
    const body = JSON.parse(String(connectionPosts()[0][1]?.body));
    expect(body.brains[0]).toEqual({
      provider: 'gemini',
      model: 'google/gemma-3-4b-it',
      enabled: true,
    });
  });

  it('(b) a local pick preloads through Ollama and saves no brain', async () => {
    const { applyModelSelection } = await import('./modelSelection');
    const outcome = await applyModelSelection({
      modelId: 'qwen3.5:4b',
      localModelIds: ['qwen3.5:4b'],
      brains: [],
    });
    expect(outcome.kind).toBe('local');
    const calls = ollamaCalls();
    expect(calls).toHaveLength(1);
    expect(String(calls[0][0])).toContain('/api/generate');
    expect(JSON.parse(String(calls[0][1]?.body)).model).toBe('qwen3.5:4b');
    expect(connectionPosts()).toHaveLength(0);
  });
});

describe('preloadModel safeguards', () => {
  it('never sends a model that is not in the local list to Ollama', async () => {
    const { preloadModel } = await import('./api');
    await preloadModel('nvidia/nemotron-3-nano-omni-30b-a3b-reasoning', undefined, {
      localModels: ['qwen3.5:4b'],
    });
    expect(ollamaCalls()).toHaveLength(0);
  });

  it('preloads a locally installed model whose name starts with a cloud prefix', async () => {
    const { preloadModel } = await import('./api');
    await preloadModel('gpt-oss:20b', undefined, {
      localModels: ['gpt-oss:20b'],
    });
    expect(ollamaCalls()).toHaveLength(1);
  });
});
