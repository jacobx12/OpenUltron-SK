import type { ConnectionBrain } from './api';

/**
 * The brain chain's list editing (Settings → AI and connection, 1.3.0):
 * 1–5 brains in priority order. Pure functions over the slot list, so the
 * panel and its tests share exactly one truth. A slot is a provider +
 * model; the provider "local" is a local Ollama model — a brain like any
 * other, which can be switched off or removed (no hard-wired fallback).
 */

export const MAX_BRAINS = 5;
export const LOCAL_PROVIDER = 'local';

export type BrainSlot = Pick<ConnectionBrain, 'provider' | 'model' | 'enabled'> & {
  /** The user's own instructions for this brain ("Vlastné pokyny").
   * Absent/empty = the brain is asked with no extra instructions. */
  instructions?: string;
};

export function canAddBrain(slots: BrainSlot[]): boolean {
  return slots.length < MAX_BRAINS;
}

export type ChainPresetName = 'cloudLocal' | 'cloudOnly' | 'localOnly';

/**
 * The chain presets (PC 1.4.2): one click fills the form with a known
 * chain — nothing is saved until Save. "cloudLocal" is the default chain
 * a fresh install starts with; its source of truth is the backend's
 * DEFAULT_CHAIN (src/ultron/server/ultron_brain.py) and this copy must
 * match it slot for slot. "cloudOnly" is the same chain without the
 * local slot; "localOnly" is just the local slot.
 */
export const CHAIN_PRESETS: Record<ChainPresetName, BrainSlot[]> = {
  cloudLocal: [
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b', enabled: true },
    { provider: 'nvidia', model: 'google/gemma-3-12b-it', enabled: true },
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', enabled: true },
    { provider: LOCAL_PROVIDER, model: 'qwen3.5:9b', enabled: true },
  ],
  cloudOnly: [
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b', enabled: true },
    { provider: 'nvidia', model: 'google/gemma-3-12b-it', enabled: true },
    { provider: 'nvidia', model: 'nvidia/nemotron-3.5-lightning-30b-a3b', enabled: true },
  ],
  localOnly: [{ provider: LOCAL_PROVIDER, model: 'qwen3.5:9b', enabled: true }],
};

/** A preset as fresh form state: a copy, so editing the form never
 * mutates the preset itself. */
export function chainPreset(name: ChainPresetName): BrainSlot[] {
  return CHAIN_PRESETS[name].map((s) => ({ ...s }));
}

/** A new slot at the end: the given provider with its default model,
 * switched on. Refused at the cap — the chain is 1–5 brains, never more. */
export function addBrain(
  slots: BrainSlot[],
  provider: string,
  model: string,
): BrainSlot[] {
  if (!canAddBrain(slots)) return slots;
  return [...slots, { provider, model, enabled: true }];
}

export function removeBrain(slots: BrainSlot[], index: number): BrainSlot[] {
  return slots.filter((_, i) => i !== index);
}

export function setBrainEnabled(
  slots: BrainSlot[],
  index: number,
  enabled: boolean,
): BrainSlot[] {
  return slots.map((s, i) => (i === index ? { ...s, enabled } : s));
}

export function setBrainProvider(
  slots: BrainSlot[],
  index: number,
  provider: string,
  model: string,
): BrainSlot[] {
  return slots.map((s, i) => (i === index ? { ...s, provider, model } : s));
}

export function setBrainModel(
  slots: BrainSlot[],
  index: number,
  model: string,
): BrainSlot[] {
  return slots.map((s, i) => (i === index ? { ...s, model } : s));
}

/** Set one brain's own instructions; the other slots keep theirs. */
export function setBrainInstructions(
  slots: BrainSlot[],
  index: number,
  instructions: string,
): BrainSlot[] {
  return slots.map((s, i) => (i === index ? { ...s, instructions } : s));
}

/** Move a slot one step up (dir -1) or down (+1): priority is the order.
 * At the edge the list comes back unchanged. */
export function moveBrain(
  slots: BrainSlot[],
  index: number,
  dir: -1 | 1,
): BrainSlot[] {
  const target = index + dir;
  if (index < 0 || index >= slots.length || target < 0 || target >= slots.length) {
    return slots;
  }
  const next = [...slots];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** The catalog list for the vision pick: only models that take images.
 * A model whose catalog entry doesn't say (vision null or absent) stays
 * — unknown is not a no. */
export function visionModels<T extends { vision?: boolean | null }>(
  models: T[],
): T[] {
  return models.filter((m) => m.vision !== false);
}
