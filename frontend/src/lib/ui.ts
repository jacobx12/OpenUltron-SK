import { useSyncExternalStore } from 'react';
import { SK_UI } from './uiSk';

/**
 * Whole-interface language. The speech language the user picks in Settings is the switch:
 * Slovenčina (sk-SK) turns the whole interface Slovak, every other language keeps the
 * English interface, exactly as the app shipped. No new dependency, no behaviour change:
 * tr() returns the original English text unless Slovak is on and a translation exists.
 */

function readSavedLang(): string {
  try {
    const saved = JSON.parse(localStorage.getItem('ultron.settings') || '{}') as { lang?: string };
    return saved.lang ?? 'en-IN';
  } catch {
    return 'en-IN';
  }
}

let currentLang: string = readSavedLang();
const listeners = new Set<() => void>();

function emit(): void {
  for (const fn of listeners) fn();
}

/** Called by UltronPage whenever the speech language changes (and once on mount). */
export function setUiLang(lang: string): void {
  if (lang === currentLang) return;
  currentLang = lang;
  emit();
}

export function uiLang(): string {
  return currentLang;
}

export function isSlovakUi(): boolean {
  return currentLang === 'sk-SK';
}

// Another tab or window changed the saved language: follow it.
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('storage', (e) => {
    if (e.key === 'ultron.settings') setUiLang(readSavedLang());
  });
}

/**
 * Translate one interface string. `{name}` placeholders are filled from params,
 * in English and Slovak alike, so dynamic text keeps working unchanged.
 */
export function tr(text: string, params?: Record<string, string | number>): string {
  let out = isSlovakUi() ? (SK_UI[text] ?? text) : text;
  if (params) {
    out = out.replace(/\{(\w+)\}/g, (whole, name: string) =>
      params[name] !== undefined ? String(params[name]) : whole,
    );
  }
  return out;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function snapshot(): string {
  return currentLang;
}

/** React hook: re-renders the component when the interface language changes. Returns tr. */
export function useTr(): typeof tr {
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return tr;
}
