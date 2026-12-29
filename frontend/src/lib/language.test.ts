import { describe, expect, it } from 'vitest';
import { isHindi, isSlovak, replyIn, replyLanguage } from './language';

describe('isHindi (which voice reads it)', () => {
  it.each(['आज मौसम अच्छा है', 'YouTube Music खोल दिया, sir', 'नमस्ते'])('Hindi: %s', (t) => expect(isHindi(t)).toBe(true));
  it.each(['The word is नमस्ते, it means hello to you', 'Good morning, sir', '12:30', ''])('not Hindi: %s', (t) => expect(isHindi(t)).toBe(false));
});

describe('isSlovak (which voice reads it)', () => {
  it.each(['Aké je dnes počasie?', 'ake je dnes pocasie', 'Áno, prosím', 'Nastav budík na sedem'])('Slovak: %s', (t) => expect(isSlovak(t)).toBe(true));
  it.each(['What is the weather today?', 'Call me tomorrow', '12:30', ''])('not Slovak: %s', (t) => expect(isSlovak(t)).toBe(false));
});

describe('replyIn', () => {
  it.each(['What is the weather today?', 'Call me tomorrow', 'Switch to humanoid', 'Play Tum Hi Ho by Arijit Singh on the speaker'])('English: %s', (t) =>
    expect(replyIn(t, 'en-IN')).toMatch(/in English only/),
  );
  it.each(['आज मौसम कैसा है', 'aaj mausam kaisa hai', 'mujhe batao kya time hua', 'kya hai'])('Hindi: %s', (t) =>
    expect(replyIn(t, 'en-IN')).toMatch(/in simple Hindi/),
  );
  it('leaves a language chosen in Settings alone', () => {
    expect(replyIn('What is the weather?', 'hi-IN')).toBe('');
    expect(replyIn('What is the weather?', 'pt-BR')).toBe('');
    expect(replyIn('What is the weather?', 'sk-SK')).toBe('');
  });
  it.each(['Aké je dnes počasie v Bratislave?', 'povedz mi spravy'])('Slovak under English settings: %s', (t) =>
    expect(replyIn(t, 'en-IN')).toMatch(/in Slovak only/),
  );
  it('says nothing about numbers alone', () => expect(replyIn('12', 'en-IN')).toBe(''));
});

describe('replyLanguage (the language chosen in Settings)', () => {
  it.each([['es-ES', 'Spanish'], ['it-IT', 'Italian'], ['pt-BR', 'Brazilian Portuguese'], ['hi-IN', 'Hindi'], ['sk-SK', 'Slovak']])('%s, with Gemma too', (lang, name) => {
    expect(replyLanguage(lang)).toContain(name);
    expect(replyLanguage(lang, true)).toBe(replyLanguage(lang)); // Gemma answered Portuguese in English
    expect(replyIn('¿Qué tiempo hace hoy?', lang)).toBe(''); // nothing pulls it back to English
  });
  it('English stays English', () => {
    expect(replyLanguage('en-IN')).toContain('Reply in English.');
    expect(replyLanguage('en-IN', true)).toContain('Reply in English,');
  });
});
