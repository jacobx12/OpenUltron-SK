import { describe, expect, it } from 'vitest';
import { apiErrorStatus, apiErrorTemplate } from './apiError';
import { SK_UI } from './uiSk';

/**
 * The wording the System card and the Pilot switch show when the backend refuses
 * or never answers (the fix for the silent catches of 1.4.3): every failure class
 * gets its own sentence, always carrying the status, and every sentence has a
 * Slovak translation — a status the user can read beats an endless "checking…".
 */
describe('apiErrorTemplate', () => {
  it('names the token problem on 401', () => {
    expect(apiErrorTemplate(401)).toContain('{status}');
    expect(apiErrorTemplate(401)).toContain('API token');
  });

  it('names the refused origin on 403', () => {
    expect(apiErrorTemplate(403)).toContain('{status}');
    expect(apiErrorTemplate(403)).toContain('origin');
  });

  it('names the missing endpoint on 404', () => {
    expect(apiErrorTemplate(404)).toContain('{status}');
    expect(apiErrorTemplate(404)).toContain('not found');
  });

  it('calls a 5xx a backend error, with its status', () => {
    for (const s of [500, 502, 503]) {
      expect(apiErrorTemplate(s)).toContain('{status}');
      expect(apiErrorTemplate(s)).toContain('error in the backend');
    }
  });

  it('renders the status through tr params, in both languages', async () => {
    const { tr, setUiLang } = await import('./ui');
    expect(tr(apiErrorTemplate(401), { status: 401 })).toBe(
      'Backend answered 401 — the interface API token is missing or invalid.',
    );
    setUiLang('sk-SK');
    expect(tr(apiErrorTemplate(401), { status: 401 })).toBe(
      'Backend odpovedal 401 — API token rozhrania chýba alebo neplatí.',
    );
    expect(tr(apiErrorTemplate(0))).toBe('Backend je nedostupný — server neodpovedal.');
    setUiLang('en-US');
  });

  it('treats 0 as unreachable, not as an HTTP answer', () => {
    expect(apiErrorTemplate(0)).toContain('unreachable');
  });

  it('falls back to the bare status for anything else', () => {
    expect(apiErrorTemplate(400)).toBe('Backend answered {status}.');
  });

  it('has a Slovak translation for every template', () => {
    for (const s of [0, 400, 401, 403, 404, 500, 503]) {
      const t = apiErrorTemplate(s);
      expect(SK_UI[t], t).toBeTruthy();
      expect(SK_UI[t], t).not.toBe(t);
    }
  });
});

describe('apiErrorStatus', () => {
  it('reads the status out of an api helper error', () => {
    expect(apiErrorStatus(new Error('Failed: 401'))).toBe(401);
    expect(apiErrorStatus(new Error('Failed: 503'))).toBe(503);
  });

  it('returns 0 for a network failure and for non-errors', () => {
    expect(apiErrorStatus(new TypeError('Failed to fetch'))).toBe(0);
    expect(apiErrorStatus('boom')).toBe(0);
    expect(apiErrorStatus(undefined)).toBe(0);
  });
});
