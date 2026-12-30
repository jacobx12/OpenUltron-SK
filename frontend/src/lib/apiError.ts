// A failed API call used to vanish into an empty catch, so a refused or unreachable
// backend looked exactly like a slow one: the System card sat on "checking…" forever
// and the Pilot switch did nothing, with no reason anywhere on screen (1.4.3
// diagnostics: the health/stats transport can fail with 401, 403 or not at all, and
// the page threw the status away). Kept out of the pages so the wording is testable
// without a browser: callers record the status, and the page renders it through
// tr() — the English here is the tr() source string, the Slovak lives in uiSk.ts.

/**
 * The tr() source template for a failed call. `{status}` is filled from tr()'s
 * params, so one template covers every status in its class. Status 0 means
 * nothing answered at all (network error, no socket — the built HUD shares the
 * server's origin, so a dead server is a failed fetch, not an HTTP response).
 */
export function apiErrorTemplate(status: number): string {
  if (status === 0) return 'Backend unreachable — the server did not answer.';
  if (status === 401) return 'Backend answered {status} — the interface API token is missing or invalid.';
  if (status === 403) return 'Backend answered {status} — the backend refused the origin of this interface.';
  if (status === 404) return 'Backend answered {status} — the endpoint was not found.';
  if (status >= 500) return 'Backend answered {status} — an error in the backend.';
  return 'Backend answered {status}.';
}

/**
 * The HTTP status inside an error thrown by the api helpers (they throw
 * `Failed: <status>`), or 0 when the error carries none (a network failure).
 */
export function apiErrorStatus(err: unknown): number {
  const m = err instanceof Error ? /(\d{3})/.exec(err.message) : null;
  return m ? Number(m[1]) : 0;
}
