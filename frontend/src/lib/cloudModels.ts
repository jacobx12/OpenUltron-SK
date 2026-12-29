import type { ConnectionModel, OpenRouterPrice } from './api';

/**
 * Shared logic for the Cloud Models panel (the model picker): which
 * connection-settings provider a palette provider's key belongs to, the
 * model id the provider itself knows, and the free/price tag of a model.
 * Pure functions, so the panel and its tests share exactly one truth.
 */

/** Palette env key name -> provider name in /v1/settings/connection.
 * Atlas Cloud is not in this map: it is a key-only entry there
 * (ConnectionSettings.extra_keys), never the brain provider. */
export const CONNECTION_BY_ENV_KEY: Record<string, string> = {
  OPENAI_API_KEY: 'openai',
  ANTHROPIC_API_KEY: 'claude',
  GEMINI_API_KEY: 'gemini',
  OPENROUTER_API_KEY: 'openrouter',
};

export const ATLAS_ENV_KEY = 'ATLASCLOUD_API_KEY';

/**
 * The id the provider's own API knows, from the palette's routing id.
 * Mirrors the server (cloud_router): "openrouter/" is a routing prefix and
 * comes off only when the rest is still a provider/model id — OpenRouter
 * owns "openrouter/auto" itself; "atlascloud/" always comes off.
 */
export function providerFacingModelId(
  connectionProvider: string,
  paletteId: string,
): string {
  if (connectionProvider === 'openrouter' && paletteId.startsWith('openrouter/')) {
    const rest = paletteId.slice('openrouter/'.length);
    return rest.includes('/') ? rest : paletteId;
  }
  if (connectionProvider === 'atlascloud' && paletteId.startsWith('atlascloud/')) {
    return paletteId.slice('atlascloud/'.length);
  }
  return paletteId;
}

export interface ModelPriceInfo {
  /** The model costs nothing (a :free id, zero catalog prices, or a
   * provider whose tier is free). */
  free: boolean;
  /** "$3 / $15 per 1M tokens" when a real catalog price is known. */
  priceLabel: string | null;
}

function perMillion(perToken: number): string {
  const v = perToken * 1_000_000;
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/\.?0+$/, '');
}

/**
 * What may honestly be shown next to a cloud model. Data comes only from
 * the provider's own catalog (OpenRouter's public /models pricing) or from
 * the model id itself (:free); when no price is known, no tag is shown —
 * nothing is guessed. NVIDIA's tier is free, so its models are free by
 * provider (the palette has no NVIDIA row today; the rule lives here for
 * every place that lists models).
 */
export function modelPriceInfo(
  connectionProvider: string,
  paletteId: string,
  catalog: Record<string, OpenRouterPrice>,
): ModelPriceInfo {
  if (connectionProvider === 'nvidia') return { free: true, priceLabel: null };
  if (connectionProvider !== 'openrouter') return { free: false, priceLabel: null };
  const id = providerFacingModelId(connectionProvider, paletteId);
  if (id.endsWith(':free')) return { free: true, priceLabel: null };
  const price = catalog[id];
  if (!price) return { free: false, priceLabel: null };
  if (price.prompt === 0 && price.completion === 0) {
    return { free: true, priceLabel: null };
  }
  return {
    free: false,
    priceLabel: `$${perMillion(price.prompt)} / $${perMillion(price.completion)} per 1M tokens`,
  };
}

/** The model picker's "type it yourself" entry — always the last one, so
 * a model the catalog does not know about is never out of reach. */
export const CUSTOM_MODEL_OPTION = '__custom__';

/**
 * The options the brain-model picker shows: the provider's catalog, with
 * the current value kept as its own first entry when the catalog does not
 * list it (a hand-typed model must survive the picker arriving). The
 * "Custom model…" entry itself is added by the picker component.
 */
export function pickerModels(
  models: ConnectionModel[],
  current: string,
): ConnectionModel[] {
  const list = [...models];
  const cur = current.trim();
  if (cur && !list.some((m) => m.id === cur)) {
    list.unshift({ id: cur, name: cur, free: false, price_label: '' });
  }
  return list;
}

/** A probe's measured time as the page shows it: "0.8 s" / "0,8 s". */
export function formatProbeMs(ms: number, slovak: boolean): string {
  const s = (ms / 1000).toFixed(1);
  return `${slovak ? s.replace('.', ',') : s} s`;
}
