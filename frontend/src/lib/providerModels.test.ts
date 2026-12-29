import { describe, expect, it } from 'vitest';

import type { ConnectionModel, ConnectionSettings } from './api';
import {
  buildProviderGroups,
  isBrainPick,
  pickBrain,
} from './providerModels';

const model = (id: string): ConnectionModel => ({
  id,
  name: id,
  free: false,
  price_label: '',
  vision: null,
});

function stateWith(
  providers: Array<{ name: string; key_set: boolean }>,
  extra: Partial<ConnectionSettings> = {},
): ConnectionSettings {
  return {
    provider: 'nvidia',
    brain_model: 'nvidia/model',
    api_base: '',
    providers: providers.map((p) => ({
      name: p.name,
      key_name: `${p.name.toUpperCase()}_API_KEY`,
      key_set: p.key_set,
      key_masked: p.key_set ? '...KEY' : '',
      default_model: '',
      recommended_model: '',
      base_url: '',
    })),
    extra_keys: [],
    brains: [
      {
        provider: 'nvidia',
        model: 'nvidia/model',
        enabled: true,
        key_set: true,
        key_masked: '...KEY',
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
    slovak: false,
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
    ...extra,
  };
}

describe('the all-providers model list', () => {
  it('contains models of at least two providers, badged by provider', () => {
    const state = stateWith([
      { name: 'nvidia', key_set: true },
      { name: 'openai', key_set: true },
    ]);
    const groups = buildProviderGroups(
      state,
      {
        nvidia: [model('nvidia/nemotron-3.5-super-vl-120b-a12b')],
        openai: [model('gpt-4o'), model('gpt-4o-mini')],
      },
      [],
      '',
    );
    const byProvider = Object.fromEntries(groups.map((g) => [g.provider, g]));
    expect(byProvider['nvidia'].models.map((m) => m.id)).toEqual([
      'nvidia/nemotron-3.5-super-vl-120b-a12b',
    ]);
    expect(byProvider['openai'].models.map((m) => m.id)).toEqual([
      'gpt-4o',
      'gpt-4o-mini',
    ]);
    expect(byProvider['openai'].label).toBe('OpenAI');
    // The local Ollama models are a group of their own.
    expect(byProvider['local'].models.map((m) => m.id)).toEqual(['qwen3.5:4b']);
  });

  it('marks a provider without a key, and still lists a public catalog', () => {
    const state = stateWith([
      { name: 'openai', key_set: false },
      { name: 'openrouter', key_set: false },
    ]);
    const groups = buildProviderGroups(
      state,
      { openrouter: [model('nvidia/nemotron-3.5-super-vl:free')] },
      [],
      '',
    );
    const openai = groups.find((g) => g.provider === 'openai');
    expect(openai?.keySet).toBe(false); // greyed, "missing key"
    expect(openai?.models).toEqual([]); // its catalog needs the key
    const openrouter = groups.find((g) => g.provider === 'openrouter');
    expect(openrouter?.keySet).toBe(false);
    // OpenRouter's catalog is public: shown even without a key.
    expect(openrouter?.models.map((m) => m.id)).toEqual([
      'nvidia/nemotron-3.5-super-vl:free',
    ]);
  });

  it('filters every group by the search text', () => {
    const state = stateWith([
      { name: 'nvidia', key_set: true },
      { name: 'openai', key_set: true },
    ]);
    const groups = buildProviderGroups(
      state,
      { nvidia: [model('nvidia/super-vl')], openai: [model('gpt-4o')] },
      [],
      'gpt',
    );
    const openai = groups.find((g) => g.provider === 'openai');
    expect(openai?.models).toHaveLength(1);
    // A keyed group with no match left is not shown at all.
    expect(groups.find((g) => g.provider === 'nvidia')).toBeUndefined();
  });
});

describe('picking a model sets the brain through the chain', () => {
  it('an OpenAI pick becomes slot 1 with provider openai, the rest kept', () => {
    const state = stateWith([{ name: 'openai', key_set: true }]);
    const brains = state.brains.map((b) => ({
      provider: b.provider,
      model: b.model,
      enabled: b.enabled,
    }));
    const next = pickBrain(brains, 'openai', 'gpt-4o');
    expect(next[0]).toEqual({
      provider: 'openai',
      model: 'gpt-4o',
      enabled: true,
    });
    // The previous first brain is demoted to slot 2, the local brain kept.
    expect(next[1]).toEqual({
      provider: 'nvidia',
      model: 'nvidia/model',
      enabled: true,
    });
    expect(next[2]).toEqual({
      provider: 'local',
      model: 'qwen3.5:4b',
      enabled: true,
    });
    expect(isBrainPick(state, 'nvidia', 'nvidia/model')).toBe(true);
    expect(isBrainPick(state, 'openai', 'gpt-4o')).toBe(false);
  });

  it('picking the same brain twice does not duplicate it', () => {
    const brains = [
      { provider: 'nvidia', model: 'n1', enabled: true },
      { provider: 'openai', model: 'gpt-4o', enabled: true },
    ];
    const next = pickBrain(brains, 'openai', 'gpt-4o');
    expect(next).toEqual([
      { provider: 'openai', model: 'gpt-4o', enabled: true },
      { provider: 'nvidia', model: 'n1', enabled: true },
    ]);
  });
});
