/** Tasks you teach Ultron on the phone: you do it once, PilotService.kt does it again. No AI is involved. */
import { invoke } from '@tauri-apps/api/core';
import { errorText } from './brain';

export type Lesson = { name: string; steps: string[] };
export type Task = { do: 'learn' | 'replay' | 'unlearn'; name: string } | { do: 'list' };

export const lessons = (): Promise<Lesson[]> =>
  invoke<{ lessons: Lesson[] }>('plugin:ultronpilot|lessons').then((r) => r.lessons, () => []);
export const unlearn = (name: string) => invoke('plugin:ultronpilot|unlearn', { name }).catch(() => undefined);

const CALL = /^[^\p{L}\p{M}\p{N}]*((hey|hej|ok|okay)\s+)?(ultron[\s,.!]+)?((please|can you|could you|pros[ií]m|m[oô][žz]e[šs])\s+)*|([\s,]+(please|pros[ií]m|ultron|sir))*[^\p{L}\p{M}\p{N}]*$/giu;
const plain = (s: string) => s.replace(CALL, '').trim();
// Diacritics don't matter: "zapnúť tmavý režim" is "zapnut tmavy rezim".
const key = (s: string) => plain(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

const TEACH = /^(?:(?:let me|i(?:['’]ll| will| want to)) (?:teach|show) you|teach you|watch me)(?: how)?(?: to)? (.{2,60})$/iu;
const TEACH_SK = /^(?:nau[čc](?: sa| [ťt]a)?|uk[aá][žz]em ti(?: ako)?|sleduj ma(?: ako)?) (.{2,60})$/iu;
const SHOW = /^let me show you (?!how )/i; // "let me show you my dog" is for the camera
const LIST = /^(?:what (?:have i taught you|tasks (?:do you know|have i taught you))|(?:show|list) (?:my |the )?(?:taught )?tasks|[čc]o som [ťt]a nau[čc]il|ak[eé] [uú]lohy (?:pozn[aá][šs]|vie[šs])|uk[aá][žz](?: mi)? (?:nau[čc]en[eé] )?[uú]lohy)$/i;

/** What *said* asks of the taught tasks, or null when it is about something else. */
export function parseTask(said: string, known: string[]): Task | null {
  const text = plain(said);
  if (LIST.test(text)) return { do: 'list' };
  const teach = !SHOW.test(text) && !/\bmy voice\b/i.test(text) && (text.match(TEACH) ?? text.match(TEACH_SK));
  if (teach && !/^(?:m[oô]j hlas|my voice)\b/i.test(teach[1])) return { do: 'learn', name: teach[1].trim() };
  const find = (s: string) => known.find((n) => key(n) === key(s));
  const forget = text.match(/^forget (?:how to |the task )?(.+)$/i) ?? text.match(/^zabudni (?:ako |[uú]lohu )?(.+)$/i);
  const gone = forget && find(forget[1]);
  if (gone) return { do: 'unlearn', name: gone };
  // Its own words, or "do …". Never something similar: the wrong task could send the wrong thing.
  const name = find(text) ?? find(text.replace(/^(?:do|run|start|repeat)(?: the task)? /i, '').replace(/^(?:urob|sprav|zopakuj)(?: [uú]lohu)? /i, ''));
  return name ? { do: 'replay', name } : null;
}

/** Does it; resolves to what Ultron says. */
export async function runTask(task: Task, known: Lesson[], signal: AbortSignal, lang = ''): Promise<string> {
  const sk = lang === 'sk-SK';
  if (task.do === 'list')
    return known.length
      ? sk ? `Naučil si ma: ${known.map((l) => l.name).join(', ')}.` : `You taught me: ${known.map((l) => l.name).join(', ')}.`
      : sk ? 'Zatiaľ nič. Povedz “Nauč sa…” a urob to raz, budem sa pozerať.' : 'Nothing yet. Say “Let me teach you to…” and do it once, I’ll watch.';
  if (task.do === 'unlearn') {
    await unlearn(task.name);
    return sk ? `Zabudnuté: ${task.name}.` : `Forgotten: ${task.name}.`;
  }
  const halt = () => void invoke('plugin:ultronpilot|halt').catch(() => undefined);
  signal.addEventListener('abort', halt);
  try {
    return (await invoke<{ said: string }>(`plugin:ultronpilot|${task.do}`, { name: task.name, lang })).said;
  } catch (e) {
    return errorText(e) === 'off'
      ? sk ? 'Pilot je vypnutý v nastaveniach prístupnosti Androidu.' : 'Pilot is switched off in Android’s Accessibility settings.'
      : sk ? 'To nevyšlo. Skús to prosím znova.' : 'That didn’t work. Please try again.';
  } finally {
    signal.removeEventListener('abort', halt);
  }
}
