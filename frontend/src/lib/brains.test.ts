import { describe, expect, it } from 'vitest';

import {
  addBrain,
  canAddBrain,
  chainPreset,
  CHAIN_PRESETS,
  LOCAL_PROVIDER,
  MAX_BRAINS,
  moveBrain,
  removeBrain,
  setBrainEnabled,
  setBrainInstructions,
  setBrainModel,
  setBrainProvider,
  visionModels,
  type BrainSlot,
} from './brains';

const slot = (provider: string, enabled = true): BrainSlot => ({
  provider,
  model: `${provider}-model`,
  enabled,
});

describe('the brain chain list', () => {
  it('adds a brain at the end, switched on', () => {
    const slots = addBrain([slot('nvidia')], 'openrouter', 'or-model');
    expect(slots).toHaveLength(2);
    expect(slots[1]).toEqual({
      provider: 'openrouter',
      model: 'or-model',
      enabled: true,
    });
  });

  it('refuses a sixth brain', () => {
    let slots: BrainSlot[] = [];
    for (let i = 0; i < MAX_BRAINS + 2; i++) {
      slots = addBrain(slots, `p${i}`, 'm');
    }
    expect(slots).toHaveLength(MAX_BRAINS);
    expect(canAddBrain(slots)).toBe(false);
  });

  it('removes a brain, including the local one', () => {
    const slots = removeBrain([slot('nvidia'), slot('local')], 1);
    expect(slots.map((s) => s.provider)).toEqual(['nvidia']);
    expect(removeBrain(slots, 5)).toEqual(slots);
  });

  it('switches a brain off without touching the others', () => {
    const slots = setBrainEnabled([slot('nvidia'), slot('local')], 1, false);
    expect(slots[0].enabled).toBe(true);
    expect(slots[1].enabled).toBe(false);
  });

  it('moves a brain up and down, and stops at the edges', () => {
    const start = [slot('a'), slot('b'), slot('c')];
    expect(moveBrain(start, 1, -1).map((s) => s.provider)).toEqual([
      'b',
      'a',
      'c',
    ]);
    expect(moveBrain(start, 1, 1).map((s) => s.provider)).toEqual([
      'a',
      'c',
      'b',
    ]);
    expect(moveBrain(start, 0, -1)).toEqual(start);
    expect(moveBrain(start, 2, 1)).toEqual(start);
  });

  it('changes provider and model of one slot only', () => {
    const start = [slot('nvidia'), slot('local')];
    const byProvider = setBrainProvider(start, 0, 'gemini', 'gemini-x');
    expect(byProvider[0]).toEqual({
      provider: 'gemini',
      model: 'gemini-x',
      enabled: true,
    });
    expect(byProvider[1]).toEqual(start[1]);
    const byModel = setBrainModel(start, 1, 'qwen3.5:4b');
    expect(byModel[1].model).toBe('qwen3.5:4b');
    expect(byModel[0]).toEqual(start[0]);
  });

  it("sets one brain's own instructions and leaves the others alone", () => {
    const start: BrainSlot[] = [
      { ...slot('nvidia'), instructions: 'Odpovedaj informáciami, nie odkazmi.' },
      slot('local'),
    ];
    const next = setBrainInstructions(start, 1, 'Odpovedaj len po slovensky.');
    expect(next[1].instructions).toBe('Odpovedaj len po slovensky.');
    expect(next[0].instructions).toBe('Odpovedaj informáciami, nie odkazmi.');
    expect(next[0].provider).toBe('nvidia');
    // Clearing the field is just an empty text — the brain keeps no extras.
    expect(setBrainInstructions(next, 0, '')[0].instructions).toBe('');
    // Moving a brain keeps its instructions with it.
    const moved = moveBrain(next, 1, -1);
    expect(moved[0].instructions).toBe('Odpovedaj len po slovensky.');
  });

  it('fills the form with the Cloud + local backup preset — the default chain', () => {
    // The preset button's whole job: setBrains(chainPreset('cloudLocal')).
    // It must match the backend's DEFAULT_CHAIN slot for slot.
    expect(chainPreset('cloudLocal')).toEqual([
      { provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b', enabled: true },
      { provider: 'nvidia', model: 'google/gemma-3-12b-it', enabled: true },
      { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', enabled: true },
      { provider: LOCAL_PROVIDER, model: 'qwen3.5:9b', enabled: true },
    ]);
  });

  it('fills the form with no local slot for the Cloud only preset', () => {
    const slots = chainPreset('cloudOnly');
    expect(slots).toHaveLength(3);
    expect(slots.some((s) => s.provider === LOCAL_PROVIDER)).toBe(false);
    expect(slots.every((s) => s.provider === 'nvidia' && s.enabled)).toBe(true);
  });

  it('fills the form with just the local slot for the Local only preset', () => {
    expect(chainPreset('localOnly')).toEqual([
      { provider: LOCAL_PROVIDER, model: 'qwen3.5:9b', enabled: true },
    ]);
  });

  it('hands out copies: editing the filled form never mutates a preset', () => {
    const slots = chainPreset('cloudOnly');
    slots[0].model = 'typed-over';
    slots.pop();
    expect(CHAIN_PRESETS.cloudOnly[0].model).toBe(
      'nvidia/nemotron-3.5-super-vl-120b-a12b',
    );
    expect(chainPreset('cloudOnly')).toHaveLength(3);
  });

  it('keeps the vision pick to models that take images', () => {
    const models = [
      { id: 'seer', vision: true },
      { id: 'blind', vision: false },
      { id: 'unknown', vision: null },
    ] as const;
    expect(visionModels([...models]).map((m) => m.id)).toEqual([
      'seer',
      'unknown',
    ]);
  });
});
