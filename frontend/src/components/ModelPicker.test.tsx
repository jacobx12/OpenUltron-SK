import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ModelPicker } from './ModelPicker';
import type { ConnectionModel } from '../lib/api';

/**
 * The brain-model picker (PC 1.2.2): real catalog models in a dropdown —
 * name, id, Free badge, catalog price — the current value kept even when
 * unlisted, "Custom model…" always last, and the plain text field whenever
 * no catalog could be had.
 */

const MODELS: ConnectionModel[] = [
  {
    id: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
    name: 'Nemotron 3.5 Super VL — vision, recommended',
    free: true,
    price_label: '',
  },
  {
    id: 'paid/model',
    name: 'Paid Model',
    free: false,
    price_label: '$3 / $15 per 1M tokens',
  },
];

describe('ModelPicker', () => {
  it('renders the catalog as options with the free badge and price', () => {
    const html = renderToStaticMarkup(
      <ModelPicker
        models={MODELS}
        source="live"
        value="nvidia/nemotron-3.5-super-vl-120b-a12b"
        onChange={() => {}}
      />,
    );
    expect(html).toContain('<select');
    expect(html).toContain('Nemotron 3.5 Super VL');
    expect(html).toContain('Free');
    expect(html).toContain('$3 / $15 per 1M tokens');
    expect(html).toContain('Custom model…');
  });

  it('keeps a hand-typed current value as its own option', () => {
    const html = renderToStaticMarkup(
      <ModelPicker
        models={MODELS}
        source="known"
        value="my/own-model"
        onChange={() => {}}
      />,
    );
    expect(html).toContain('my/own-model');
    expect(html).toContain('<select');
  });

  it('falls back to the text field when there is no catalog', () => {
    const html = renderToStaticMarkup(
      <ModelPicker models={[]} source="none" value="typed/model" onChange={() => {}} />,
    );
    expect(html).toContain('<input');
    expect(html).toContain('typed/model');
    expect(html).not.toContain('<select');
  });

  it('falls back to the text field while the catalog loads', () => {
    const html = renderToStaticMarkup(
      <ModelPicker models={null} source="none" value="" onChange={() => {}} />,
    );
    expect(html).toContain('<input');
  });
});
