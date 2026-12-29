import { describe, expect, it } from 'vitest';
import {
  CONNECTION_BY_ENV_KEY,
  modelPriceInfo,
  providerFacingModelId,
} from './cloudModels';

/**
 * The Cloud Models panel's shared logic: which connection provider a key
 * belongs to, the id the provider itself knows, and the free/price tag —
 * from the provider's own catalog data only, never guessed.
 */

describe('provider mapping', () => {
  it('maps the palette env keys to connection providers', () => {
    expect(CONNECTION_BY_ENV_KEY.OPENAI_API_KEY).toBe('openai');
    expect(CONNECTION_BY_ENV_KEY.ANTHROPIC_API_KEY).toBe('claude');
    expect(CONNECTION_BY_ENV_KEY.GEMINI_API_KEY).toBe('gemini');
    expect(CONNECTION_BY_ENV_KEY.OPENROUTER_API_KEY).toBe('openrouter');
    // Atlas Cloud is a key-only entry, never the brain provider.
    expect(CONNECTION_BY_ENV_KEY.ATLASCLOUD_API_KEY).toBeUndefined();
  });
});

describe('providerFacingModelId', () => {
  it('strips the OpenRouter routing prefix only when a provider/model remains', () => {
    expect(
      providerFacingModelId('openrouter', 'openrouter/anthropic/claude-sonnet-4.5'),
    ).toBe('anthropic/claude-sonnet-4.5');
    // OpenRouter owns this id itself — it must survive.
    expect(providerFacingModelId('openrouter', 'openrouter/auto')).toBe('openrouter/auto');
    expect(
      providerFacingModelId('openrouter', 'nvidia/nemotron-3.5-lightning:free'),
    ).toBe('nvidia/nemotron-3.5-lightning:free');
  });

  it('strips the Atlas prefix and leaves other providers alone', () => {
    expect(
      providerFacingModelId('atlascloud', 'atlascloud/openai/gpt-4.1-mini'),
    ).toBe('openai/gpt-4.1-mini');
    expect(providerFacingModelId('openai', 'gpt-4o')).toBe('gpt-4o');
    expect(providerFacingModelId('claude', 'claude-sonnet-4-6')).toBe(
      'claude-sonnet-4-6',
    );
  });
});

describe('modelPriceInfo', () => {
  it('marks a :free OpenRouter model as free, with no catalog at all', () => {
    expect(
      modelPriceInfo('openrouter', 'nvidia/nemotron-3.5-lightning:free', {}),
    ).toEqual({ free: true, priceLabel: null });
  });

  it('marks zero catalog pricing as free', () => {
    const catalog = { 'x/y': { prompt: 0, completion: 0 } };
    expect(modelPriceInfo('openrouter', 'x/y', catalog).free).toBe(true);
  });

  it('shows the real catalog price per 1M tokens for a paid model', () => {
    const catalog = {
      'deepseek/deepseek-r1-0528': { prompt: 0.0000005, completion: 0.00000219 },
    };
    expect(
      modelPriceInfo('openrouter', 'openrouter/deepseek/deepseek-r1-0528', catalog),
    ).toEqual({ free: false, priceLabel: '$0.5 / $2.19 per 1M tokens' });
  });

  it('shows nothing when the price is unknown — never a guess', () => {
    expect(modelPriceInfo('openrouter', 'some/model', {})).toEqual({
      free: false,
      priceLabel: null,
    });
    expect(modelPriceInfo('openai', 'gpt-4o', {})).toEqual({
      free: false,
      priceLabel: null,
    });
  });

  it("treats NVIDIA's tier as free by provider", () => {
    expect(
      modelPriceInfo('nvidia', 'nvidia/nemotron-3.5-super-vl-120b-a12b', {}),
    ).toEqual({ free: true, priceLabel: null });
  });
});
