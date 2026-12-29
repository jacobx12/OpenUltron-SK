import { describe, expect, it } from 'vitest';

import {
  addBrain,
  canAddBrain,
  MAX_BRAINS,
  moveBrain,
  removeBrain,
  setBrainEnabled,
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
