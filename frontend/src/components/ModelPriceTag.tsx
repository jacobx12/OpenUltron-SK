import { tr } from '../lib/ui';
import { modelPriceInfo, type ModelPriceInfo } from '../lib/cloudModels';
import type { OpenRouterPrice } from '../lib/api';

/**
 * The small tag next to a cloud model in the picker: "Free" for a model
 * that costs nothing, or its real catalog price per 1M tokens. Renders
 * nothing when the price is unknown — an unknown price is never guessed.
 */
export function ModelPriceTag({
  connectionProvider,
  modelId,
  catalog,
  info,
}: {
  connectionProvider: string;
  modelId: string;
  catalog?: Record<string, OpenRouterPrice>;
  info?: ModelPriceInfo;
}) {
  const price = info ?? modelPriceInfo(connectionProvider, modelId, catalog ?? {});
  if (price.free) {
    return (
      <span
        className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0"
        style={{
          background: 'color-mix(in srgb, var(--color-success) 12%, transparent)',
          color: 'var(--color-success)',
        }}
      >
        {tr('Free')}
      </span>
    );
  }
  if (price.priceLabel) {
    return (
      <span
        className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0"
        style={{
          background: 'var(--color-bg-secondary)',
          color: 'var(--color-text-tertiary)',
        }}
      >
        {price.priceLabel}
      </span>
    );
  }
  return null;
}
