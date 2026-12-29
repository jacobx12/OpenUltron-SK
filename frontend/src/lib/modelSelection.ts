import {
  getConnectionSettings,
  preloadModel,
  saveConnectionSettings,
} from './api';
import { LOCAL_PROVIDER, type BrainSlot } from './brains';
import { providerFacingModelId } from './cloudModels';
import { ATLAS_PROVIDER, pickBrain } from './providerModels';

/**
 * What a pick in the command palette does (PC 1.4.0, plan point E).
 *
 * The palette mixes two kinds of models, and they take different paths:
 * a real local Ollama model is preloaded through Ollama, while a cloud
 * model (any provider's catalog model — NVIDIA, OpenRouter, Google,
 * Anthropic, OpenAI, DeepSeek, GLM, Atlas, Custom…) is NEVER preloaded
 * through Ollama (Ollama answers 404 for it); instead the pick becomes
 * slot 1 of the brain chain through the connection settings, exactly
 * like a pick in the provider groups (1.3.0).
 *
 * Which kind a model is comes from its source, not from its name: the
 * palette group it was picked in, the provider catalog that lists it, or
 * the list of locally installed Ollama models. The old prefix list in
 * preloadModel stays only as a supplementary safeguard. A model whose
 * source is unknown and which is not locally installed is treated as
 * cloud — safer than a 404.
 */

export interface ModelSelectionContext {
  /** The palette group the model was picked in, when known: a connection
   * provider name, "local", or "atlascloud". */
  provider?: string;
  /** The runtime owner of the model entry, when known ("litellm" = the
   * cloud runtime). */
  owner?: string;
  /** Names of the locally installed Ollama models. */
  localModelIds?: Iterable<string>;
  /** Model id -> connection provider, built from the providers' catalogs
   * the palette already fetched. */
  catalogProviders?: Record<string, string>;
}

export type ModelSelection =
  | { kind: 'local'; modelId: string }
  | { kind: 'cloud'; modelId: string; provider: string | null };

const CLOUD_PREFIXES = ['gpt-', 'o1-', 'o3-', 'o4-', 'claude-', 'gemini-', 'openrouter/'];

export function classifyModelSelection(
  modelId: string,
  ctx: ModelSelectionContext,
): ModelSelection {
  // The group the pick came from is the strongest source there is.
  if (ctx.provider) {
    return ctx.provider === LOCAL_PROVIDER
      ? { kind: 'local', modelId }
      : { kind: 'cloud', modelId, provider: ctx.provider };
  }
  // A provider's own catalog lists it = that provider's cloud model.
  const catalogProvider = ctx.catalogProviders?.[modelId];
  if (catalogProvider) {
    return catalogProvider === LOCAL_PROVIDER
      ? { kind: 'local', modelId }
      : { kind: 'cloud', modelId, provider: catalogProvider };
  }
  // Locally installed in Ollama = a local model, whatever its name
  // resembles (a local gpt-oss is not an OpenAI model).
  if (ctx.localModelIds !== undefined && new Set(ctx.localModelIds).has(modelId)) {
    return { kind: 'local', modelId };
  }
  if (ctx.owner === 'litellm' || CLOUD_PREFIXES.some((p) => modelId.startsWith(p))) {
    return { kind: 'cloud', modelId, provider: null };
  }
  // Unknown source and not locally installed: cloud, never an Ollama 404.
  return { kind: 'cloud', modelId, provider: null };
}

export interface ApplyModelSelectionArgs extends ModelSelectionContext {
  modelId: string;
  /** The current brain chain, when the caller already holds the
   * connection settings; otherwise it is read from the server. */
  brains?: BrainSlot[];
}

export interface ModelSelectionOutcome {
  kind: 'local' | 'cloud';
  /** The cloud provider the pick belongs to, when known. */
  provider: string | null;
  /** True when the pick was saved as slot 1 of the brain chain through
   * the connection settings. Atlas Cloud has no brain provider there
   * (key-only), and an unknown provider cannot be saved either — those
   * picks still never touch Ollama. */
  brainSaved: boolean;
}

export async function applyModelSelection(
  args: ApplyModelSelectionArgs,
): Promise<ModelSelectionOutcome> {
  let { localModelIds, brains } = args;
  // Without the caller's own knowledge, read the one source of truth:
  // the connection settings carry both the locally installed Ollama
  // models and the brain chain.
  if (localModelIds === undefined || (brains === undefined && args.provider !== ATLAS_PROVIDER)) {
    try {
      const state = await getConnectionSettings();
      if (localModelIds === undefined) {
        localModelIds = state.ollama.models.map((m) => m.name);
      }
      if (brains === undefined) {
        brains = state.brains.map((b) => ({
          provider: b.provider,
          model: b.model,
          enabled: b.enabled,
        }));
      }
    } catch {
      // No settings to read: classification falls back to "unknown
      // source = cloud", and a cloud pick simply cannot be saved.
    }
  }

  const sel = classifyModelSelection(args.modelId, {
    provider: args.provider,
    owner: args.owner,
    localModelIds,
    catalogProviders: args.catalogProviders,
  });

  if (sel.kind === 'local') {
    await preloadModel(sel.modelId, args.owner, {
      source: 'local',
      localModels: localModelIds,
    });
    return { kind: 'local', provider: null, brainSaved: false };
  }

  const provider = sel.provider;
  if (provider && provider !== ATLAS_PROVIDER && brains !== undefined) {
    const facing = providerFacingModelId(provider, sel.modelId);
    await saveConnectionSettings({ brains: pickBrain(brains, provider, facing) });
    return { kind: 'cloud', provider, brainSaved: true };
  }
  return { kind: 'cloud', provider, brainSaved: false };
}
