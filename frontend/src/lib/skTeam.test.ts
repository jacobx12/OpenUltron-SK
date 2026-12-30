import { describe, expect, it } from 'vitest';
import { tr as ui, setUiLang as activateUi } from './ui';
import { readBoard } from '../components/Team';
import { sttLanguage } from './utterance';
import { replyLanguage } from './language';

describe('Slovak team edition', () => {
  it('switches menu and voice together and restores the original labels', () => {
    try {
      activateUi('sk-SK');
      expect(ui('Settings')).toBe('Nastavenia');
      expect(ui('Language you speak')).toBe('Jazyk, ktorým hovoríš');
      expect(ui('custom-free-model-id')).toBe('custom-free-model-id');
      expect(sttLanguage('sk-SK', true)).toBe('sk');
      expect(replyLanguage('sk-SK')).toContain('Slovak');
      for (const lang of ['en-IN', 'en-US', 'en-GB', 'es-ES', 'pt-BR', 'hi-IN', 'it-IT']) {
        activateUi(lang);
        expect(ui('Settings')).toBe('Settings');
      }
    } finally {
      activateUi('en-IN');
    }
  });
  it('handles split UTF-8 characters in the team feed', async () => {
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const bytes = new TextEncoder().encode('{"stage":"work","text":"čučoriedky"}\n{"stage":"end"}');
        for (const byte of bytes) controller.enqueue(new Uint8Array([byte]));
        controller.close();
      },
    });
    const rows = [];
    for await (const row of readBoard(stream)) rows.push(row);
    expect(rows).toEqual([{ stage: 'work', text: 'čučoriedky' }, { stage: 'end' }]);
  });
});
