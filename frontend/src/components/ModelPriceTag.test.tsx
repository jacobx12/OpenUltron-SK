import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ModelPriceTag } from './ModelPriceTag';

/**
 * The tag next to a cloud model: "Free" for a :free model, the real
 * catalog price for a paid one, and nothing at all when the price is
 * unknown.
 */

describe('ModelPriceTag', () => {
  it('shows the Free badge for a :free model', () => {
    const html = renderToStaticMarkup(
      <ModelPriceTag
        connectionProvider="openrouter"
        modelId="nvidia/nemotron-3.5-lightning:free"
        catalog={{}}
      />,
    );
    expect(html).toContain('Free');
  });

  it('shows the catalog price for a paid model', () => {
    const html = renderToStaticMarkup(
      <ModelPriceTag
        connectionProvider="openrouter"
        modelId="openrouter/anthropic/claude-sonnet-4.5"
        catalog={{
          'anthropic/claude-sonnet-4.5': { prompt: 0.000003, completion: 0.000015 },
        }}
      />,
    );
    expect(html).toContain('$3 / $15 per 1M tokens');
    expect(html).not.toContain('Free');
  });

  it('renders nothing when the price is unknown', () => {
    const html = renderToStaticMarkup(
      <ModelPriceTag connectionProvider="openai" modelId="gpt-4o" catalog={{}} />,
    );
    expect(html).toBe('');
  });
});
