import { isHindi, isSlovak } from './language';

/**
 * The voice follows the language of the reply (1.4.2): a Slovak answer is read
 * by a Slovak voice, an English one by an English voice of the chosen variant,
 * and so on. These are the pure decisions behind that — who speaks, in what
 * language — kept out of the page so they can be tested.
 */

export type VoiceLike = { name: string; lang: string };

const base = (lang: string) => lang.replace('_', '-').toLowerCase().split('-')[0];
const norm = (lang: string) => lang.replace('_', '-').toLowerCase();

/**
 * The language one piece of text will be read in. Hindi and Slovak are told
 * from the text itself (an English voice mangles both); anything else uses
 * the conversation's language — the language of what the user just said, as
 * computed by replyLangFor for their message — or the Settings language.
 */
export function replyLangFor(text: string, settingsLang: string, conversationLang?: string): string {
  if (isHindi(text)) return 'hi-IN';
  if (isSlovak(text)) return 'sk-SK';
  return conversationLang || settingsLang;
}

/**
 * The browser voice for one reply language. A hand-picked voice (manualName)
 * wins only for its own language: switch the conversation's language and the
 * voice follows the language instead. Without a voice for the language, the
 * nearest available one is used — same language, another region first, then
 * English — and undefined means "the browser's own default for that lang".
 */
export function pickVoiceForLang<T extends VoiceLike>(voices: T[], lang: string, manualName = ''): T | undefined {
  if (manualName) {
    const manual = voices.find((v) => v.name === manualName);
    if (manual && base(manual.lang) === base(lang)) return manual;
  }
  const natural = (v: T) => /natural|neural/i.test(v.name);
  const exact = voices.filter((v) => norm(v.lang) === norm(lang));
  if (exact.length) return exact.find(natural) ?? exact[0];
  const sameLang = voices.filter((v) => base(v.lang) === base(lang));
  if (sameLang.length) return sameLang.find(natural) ?? sameLang[0];
  if (base(lang) !== 'en') {
    const en = voices.filter((v) => base(v.lang) === 'en');
    if (en.length) return en.find((v) => norm(v.lang) === 'en-gb') ?? en.find(natural) ?? en[0];
  }
  return undefined;
}
