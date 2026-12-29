import { describe, expect, it } from 'vitest';
import { pickVoiceForLang, replyLangFor, type VoiceLike } from './voiceLang';

const VOICES: VoiceLike[] = [
  { name: 'Microsoft Ryan - English (United Kingdom)', lang: 'en-GB' },
  { name: 'Microsoft Christopher - English (United States)', lang: 'en-US' },
  { name: 'Microsoft Prabhat - English (India)', lang: 'en-IN' },
  { name: 'Microsoft Lukas - Slovak (Slovakia)', lang: 'sk-SK' },
  { name: 'Microsoft Madhur - Hindi (India)', lang: 'hi-IN' },
  { name: 'Microsoft Alvaro - Spanish (Spain)', lang: 'es-ES' },
];

describe('replyLangFor (which language a reply is read in)', () => {
  it('Slovak text is read in Slovak, whatever the setting', () => {
    expect(replyLangFor('Aké je dnes počasie?', 'en-GB')).toBe('sk-SK');
    expect(replyLangFor('Dobrý deň, pane.', 'en-US', 'en-US')).toBe('sk-SK');
  });

  it('Hindi text is read in Hindi', () => {
    expect(replyLangFor('नमस्ते सर', 'en-IN')).toBe('hi-IN');
  });

  it('English follows the conversation language, else the setting variant', () => {
    expect(replyLangFor('What is the weather today?', 'en-GB')).toBe('en-GB');
    expect(replyLangFor('What is the weather today?', 'en-IN', 'en-US')).toBe('en-US');
    expect(replyLangFor('Gracias.', 'es-ES')).toBe('es-ES');
  });
});

describe('pickVoiceForLang (the voice follows the reply language)', () => {
  it('a Slovak reply gets the Slovak voice', () => {
    expect(pickVoiceForLang(VOICES, 'sk-SK')?.name).toContain('Lukas');
  });

  it('an English reply gets the voice of the chosen variant', () => {
    expect(pickVoiceForLang(VOICES, 'en-GB')?.name).toContain('Ryan');
    expect(pickVoiceForLang(VOICES, 'en-US')?.name).toContain('Christopher');
    expect(pickVoiceForLang(VOICES, 'en-IN')?.name).toContain('Prabhat');
  });

  it('switching language mid-conversation switches the voice', () => {
    const manual = 'Microsoft Lukas - Slovak (Slovakia)';
    expect(pickVoiceForLang(VOICES, 'sk-SK', manual)?.name).toBe(manual); // its own language: it wins
    expect(pickVoiceForLang(VOICES, 'en-GB', manual)?.name).toContain('Ryan'); // switched: the language wins
  });

  it('falls back to the nearest voice when the language has none', () => {
    const noSlovak = VOICES.filter((v) => v.lang !== 'sk-SK');
    expect(pickVoiceForLang(noSlovak, 'sk-SK')?.lang).toBe('en-GB'); // English fallback, British first
    expect(pickVoiceForLang([], 'sk-SK')).toBeUndefined(); // nothing at all: browser default
    const usOnly = VOICES.filter((v) => v.lang === 'en-US');
    expect(pickVoiceForLang(usOnly, 'en-GB')?.lang).toBe('en-US'); // same language, other region
  });
});
