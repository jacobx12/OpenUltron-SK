import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SecretInput } from './SecretInput';

/**
 * The secret field used for API keys and the Gmail app password: the eye
 * flips it between password and text so a pasted value can be checked, and
 * nothing intercepts pasting (the component installs no onPaste handler —
 * the input is a plain input by construction).
 */

describe('SecretInput', () => {
  it('renders as a password field with a show button while hidden', () => {
    const html = renderToStaticMarkup(
      <SecretInput
        value="sk-or-secret"
        onChange={vi.fn()}
        visible={false}
        onToggleVisible={vi.fn()}
      />,
    );
    expect(html).toContain('type="password"');
    expect(html).toContain('Show the key');
    expect(html).not.toContain('onpaste');
  });

  it('renders as plain text with a hide button while visible', () => {
    const html = renderToStaticMarkup(
      <SecretInput
        value="sk-or-secret"
        onChange={vi.fn()}
        visible={true}
        onToggleVisible={vi.fn()}
      />,
    );
    expect(html).toContain('type="text"');
    expect(html).toContain('value="sk-or-secret"');
    expect(html).toContain('Hide the key');
  });
});
