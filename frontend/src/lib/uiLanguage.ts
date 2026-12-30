import { authHeaders } from './api';

export function savedUiLanguage(): string {
  try {
    return JSON.parse(localStorage.getItem('ultron.settings') || '{}').lang || 'en-IN';
  } catch {
    return 'en-IN';
  }
}

let write = Promise.resolve();
export function syncDesktop(voice: string) {
  write = write
    .catch(() => {})
    .then(async () => {
      const r = await fetch('/v1/ultron/slovak', {
        method: 'POST',
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ voice }),
        signal: AbortSignal.timeout(6000),
      });
      if (!r.ok) throw Error('voice preference');
    });
  return write;
}
