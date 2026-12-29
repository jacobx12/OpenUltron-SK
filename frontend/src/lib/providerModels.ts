import type { ConnectionModel, ConnectionSettings } from './api';
import { LOCAL_PROVIDER, type BrainSlot } from './brains';

/**
 * The model picker's all-providers list (PC 1.3.0): the desktop palette
 * used to show only the runtime's own model list (on a NVIDIA setup, only
 * NVIDIA models). These pure functions build one grouped, searchable list
 * from the connection settings' catalogs — every configured provider,
 * each model badged with its provider — and turn a pick into the brain
 * chain save that makes it the brain, through the same connection
 * settings as everything else. Atlas Cloud is key-only in the connection
 * settings (no brain provider), so its group is built from the palette's
 * own list and a pick there keeps the palette's model selection.
 */

export const ATLAS_PROVIDER = 'atlascloud';

export const PROVIDER_GROUP_LABELS: Record<string, string> = {
  nvidia: 'NVIDIA',
  openrouter: 'OpenRouter',
  gemini: 'Google',
  glm: 'Z.ai GLM',
  openai: 'OpenAI',
  claude: 'Anthropic',
  deepseek: 'DeepSeek',
  custom: 'Custom',
  atlascloud: 'Atlas Cloud',
  local: 'Local — Ollama',
};

export interface ProviderGroup {
  /** Connection provider name, "local", or "atlascloud". */
  provider: string;
  label: string;
  /** False = no saved key: the group shows greyed with a missing-key
   * note. A public catalog (OpenRouter) still lists its models. */
  keySet: boolean;
  models: ConnectionModel[];
}

function matches(model: ConnectionModel, query: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  return (
    model.id.toLowerCase().includes(q) || model.name.toLowerCase().includes(q)
  );
}

export function buildProviderGroups(
  state: ConnectionSettings,
  catalogs: Record<string, ConnectionModel[]>,
  atlasModels: ConnectionModel[],
  query: string,
): ProviderGroup[] {
  const groups: ProviderGroup[] = [];
  for (const p of state.providers) {
    const models = (catalogs[p.name] ?? []).filter((m) => matches(m, query));
    // A group earns its place when it has models to offer, or when the
    // missing key is exactly what the user needs to be told.
    if (models.length > 0 || !p.key_set) {
      groups.push({
        provider: p.name,
        label: PROVIDER_GROUP_LABELS[p.name] ?? p.name,
        keySet: p.key_set,
        models,
      });
    }
  }
  const atlasKey = state.extra_keys.find((k) => k.name === ATLAS_PROVIDER);
  const atlas = atlasModels.filter((m) => matches(m, query));
  if (atlas.length > 0 || !(atlasKey?.key_set ?? false)) {
    groups.push({
      provider: ATLAS_PROVIDER,
      label: PROVIDER_GROUP_LABELS[ATLAS_PROVIDER],
      keySet: atlasKey?.key_set ?? false,
      models: atlas,
    });
  }
  const local = state.ollama.models
    .map(
      (m): ConnectionModel => ({
        id: m.name,
        name: m.name,
        free: true,
        price_label: '',
        vision: m.vision,
      }),
    )
    .filter((m) => matches(m, query));
  if (local.length > 0) {
    groups.push({
      provider: LOCAL_PROVIDER,
      label: PROVIDER_GROUP_LABELS[LOCAL_PROVIDER],
      keySet: true, // a local model needs no key
      models: local,
    });
  }
  return groups;
}

/** The chain after picking (provider, model) as the brain: the pick
 * becomes slot 1 (switched on); every other brain keeps its place behind
 * it — the previous first brain is demoted, never deleted — and a slot
 * that already is the pick is not duplicated. */
export function pickBrain(
  brains: BrainSlot[],
  provider: string,
  model: string,
): BrainSlot[] {
  const rest = brains.filter(
    (b) => !(b.provider === provider && b.model === model),
  );
  return [{ provider, model, enabled: true }, ...rest].slice(0, 5);
}

/** Whether (provider, model) is the brain that answers first right now. */
export function isBrainPick(
  state: ConnectionSettings,
  provider: string,
  model: string,
): boolean {
  const first = state.brains?.[0];
  return (
    !!first &&
    first.enabled &&
    first.provider === provider &&
    first.model === model
  );
}
