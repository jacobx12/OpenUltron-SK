import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SK_UI } from './uiSk';

/**
 * The interface language follows the speech language: Slovenčina (sk-SK) turns the whole UI
 * Slovak, every other language keeps the English original. These tests pin that down and make
 * sure the Slovak dictionary covers the strings the components actually pass to tr().
 */

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
  vi.resetModules();
});

async function loadUi(lang: string) {
  store.set('ultron.settings', JSON.stringify({ lang }));
  return import('./ui');
}

describe('ui language', () => {
  it('returns Slovak when Slovenčina is the speech language', async () => {
    const { tr, isSlovakUi } = await loadUi('sk-SK');
    expect(isSlovakUi()).toBe(true);
    expect(tr('Settings')).toBe('Nastavenia');
    expect(tr('Ask Ultron')).toBe('Opýtaj sa Ultrona');
    expect(tr('Voice and language')).toBe('Hlas a jazyk');
  });

  it('keeps English for every other language', async () => {
    for (const lang of ['en-US', 'hi-IN', 'es-ES', 'pt-BR']) {
      const { tr, isSlovakUi } = await loadUi(lang);
      expect(isSlovakUi()).toBe(false);
      expect(tr('Settings')).toBe('Settings');
    }
  });

  it('switches live with setUiLang', async () => {
    const ui = await loadUi('en-US');
    expect(ui.tr('Settings')).toBe('Settings');
    ui.setUiLang('sk-SK');
    expect(ui.tr('Settings')).toBe('Nastavenia');
    ui.setUiLang('en-US');
    expect(ui.tr('Settings')).toBe('Settings');
  });

  it('fills {params} in both languages', async () => {
    const ui = await loadUi('sk-SK');
    expect(ui.tr('Version {version}', { version: '1.0.8' })).toBe('Verzia 1.0.8');
    ui.setUiLang('en-US');
    expect(ui.tr('Version {version}', { version: '1.0.8' })).toBe('Version 1.0.8');
  });

  it('translates the settings sections, HUD texts and greetings', async () => {
    const { tr } = await loadUi('sk-SK');
    // Settings menu sections (from sk.2 live-test screenshots)
    expect(tr('AI and keys')).toBe('AI a kľúče');
    expect(tr('Your PC')).toBe('Tvoj PC');
    expect(tr('Voice and language')).toBe('Hlas a jazyk');
    expect(tr('Conversation')).toBe('Konverzácia');
    expect(tr('Look and theme')).toBe('Vzhľad a téma');
    expect(tr('Support Ultron')).toBe('Podpor Ultrona');
    expect(tr('About and help')).toBe('O aplikácii a pomoc');
    expect(tr('Voice')).toBe('Hlas');
    expect(tr('Replies')).toBe('Odpovede');
    expect(tr('Say “Ultron” to start')).toBe('Povedz „Ultron“ na spustenie');
    expect(tr('Version {version}', { version: '1.0.8' })).toBe('Verzia 1.0.8');
    expect(tr('Version {version} is ready for you', { version: '1.0.9' })).toBe('Verzia 1.0.9 je pre teba pripravená');
    expect(tr('{style} replies, calls you {name}', { style: tr('Short'), name: 'sir' })).toBe('Krátke odpovede, oslovuje ťa „sir“');
    // HUD
    expect(tr('Tap the core to talk')).toBe('Ťukni na jadro a hovor');
    expect(tr('Standalone')).toBe('Samostatný režim');
    expect(tr('Ask about what you see')).toBeTruthy();
    expect(tr('Ask about what you see')).not.toBe('Ask about what you see');
    expect(tr('Pilot: I use your phone for you')).not.toBe('Pilot: I use your phone for you');
    // Greetings by time of day
    expect(tr('Good morning')).toBe('Dobré ráno');
    expect(tr('Good afternoon')).toBe('Dobré popoludnie');
    expect(tr('Good evening')).toBe('Dobrý večer');
  });

  it('keeps the composed English subtitles byte-identical in English mode', async () => {
    const { tr } = await loadUi('en-US');
    expect(tr('{style} replies, calls you {name}', { style: 'Short', name: 'sir' })).toBe('Short replies, calls you sir');
    expect(tr('Version {version} is ready for you', { version: '1.0.6' })).toBe('Version 1.0.6 is ready for you');
  });

  it('falls back to the English original for untranslated keys', async () => {
    const { tr } = await loadUi('sk-SK');
    expect(tr('Qwen 3.5 9B')).toBe('Qwen 3.5 9B');
  });
});

/** Keys that must stay as they are: names, model names, code, CSS values, provider labels. */
const IDENTITY = /^(⌘|Esc|Ctrl|Cmd|Shift|\+1|~|&|#|\d|rgba|auto|1fr|translate|width|background|pulse|')|API_KEY|_API|monospace|sans-serif|ultron (doctor|init|brain)|COPYABLE:|github\.com|input, textarea|button:not|JetBrains|Inter.*Segoe|SF Mono|http|DELETE$|POST$|OFF$|CPU$|GPU$|RAM$|VRAM$|MLX$|STEP$|Cron$|ID:$|GB\)$|MB\.$|&quot;|&rarr;|&middot;|&mdash;|Query:|"Send from"|e\.g\.|~\/|shell & exec|Open developer|Sign up at sendblue|Go to your API|Privacy &amp|Pro Preview|Flash —|Flash Lite|— (fast|reasoning|balanced|fastest|capable|cheap|largest|lightweight|recommended)|via (OpenRouter|Atlas Cloud)|OpenAI-style|iMessage|USDT|UPI|LM Studio|SGLang|llama|Phi-|Gemma 3|Mistral|DeepSeek|Llama 3|Claude|GPT-|Qwen|Gemini 3|NVIDIA$|OpenAI$|Anthropic$|Google$|Ultron$|ULTRON|Pilot$|Slack$|Hindi$|Español$|Português|Slovenčina$|Kaffee$|Hunt ·|Live -$|VISION|Mini$|API (URL|Secret|Server|token)|App Token|Bot Token|Client (ID|Secret)|ColBERT|BM25|Hybrid \(BM25|Docker \(|Command Line \(|Cost Comparison|Active &mdash|Kokoro|Open Ultron|Nový rozhovor\.|OmniRoute:|Available ·|Connected ·|Automatic \(|OpenRouter$|Atlas Cloud$|U·L·T·R·O·N|PRO1|@mrashwathama|“Ultron”/;

const SOURCES = import.meta.glob<string>(['../pages/**/*.tsx', '../components/**/*.tsx', '../App.tsx'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

function collectTrKeys(): Set<string> {
  const keys = new Set<string>();
  for (const src of Object.values(SOURCES)) {
    for (const m of src.matchAll(/\btr\(\s*"((?:[^"\\]|\\.)*)"/g)) {
      try {
        keys.add(JSON.parse(`"${m[1]}"`));
      } catch {
        /* not a plain literal */
      }
    }
  }
  return keys;
}

describe('Slovak dictionary coverage', () => {
  it('covers the key screens', () => {
    for (const k of ['Settings', 'Ask Ultron', 'Voice and language', 'AI and keys', 'About and help', 'Your PC', 'Look and theme', 'What’s new in', 'Got it', 'Stop', 'Send', 'Search', 'Dashboard', 'Agents', 'Logs', 'Conversation', 'Support Ultron', 'Tap the core to talk', 'Standalone', 'Good morning', 'Good afternoon', 'Good evening', '{style} replies, calls you {name}', 'Version {version}']) {
      expect(SK_UI[k], k).toBeTruthy();
      expect(SK_UI[k], k).not.toBe(k);
    }
  });

  it('has a Slovak translation for every UI string the components use', () => {
    const keys = collectTrKeys();
    const missing = [...keys].filter((k) => !(k in SK_UI) && !IDENTITY.test(k));
    expect(missing).toEqual([]);
  });

  it('translates a large share of the interface', () => {
    const keys = collectTrKeys();
    const done = [...keys].filter((k) => k in SK_UI).length;
    expect(done / keys.size).toBeGreaterThan(0.85);
  });
});
