/**
 * Routines: one phrase that does several instant commands.
 * "When I say movie time, volume 40, turn off the flashlight and open Netflix." Later: "Movie time."
 * Understood here without an AI. The phone can't notice by itself yet that you got home, so "when I
 * get home, …" waits for you to say "I'm home". Only what commands.ts understands can be a step.
 */
import { parseCommand, runCommand } from './commands';

export type Routine = { say: string; steps: string[] };

const ROUTINES = 'ultron.phone.routines';
const MOST = 30;
const load = (): Routine[] => {
  try {
    const kept = JSON.parse(localStorage.getItem(ROUTINES) || '[]');
    return Array.isArray(kept) ? kept.filter((r) => typeof r?.say === 'string' && Array.isArray(r.steps) && r.steps.every((s: unknown) => typeof s === 'string')) : [];
  } catch {
    return [];
  }
};
const save = (items: Routine[]) => localStorage.setItem(ROUTINES, JSON.stringify(items));

/** What was said without "hey Ultron, please", as typed. */
const clean = (s: string) =>
  s.trim().replace(/’/g, "'").replace(/^(?:(?:hey|hej|ok|okay)\s+)?(?:ultron[\s,.!]+)?(?:(?:please|can you|could you|pros[ií]m|m[oô][žz]e[šs])\s+)*/i, '').replace(/(?:[\s,]+(?:please|pros[ií]m|ultron))?[\s.!?]+$|[\s,]+(?:please|pros[ií]m|ultron)$/i, '');
/** Two ways to say or write the same phrase give the same key. Diacritics don't matter: "filmový čas" is "filmovy cas". */
const key = (s: string) =>
  clean(s).toLowerCase().replace(/\bi am\b/g, "i'm").normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** Moments the phone can't notice by itself yet, and what you say instead. */
const MOMENTS: [RegExp, string][] = [
  [/^(?:get|come|arrive|reach|am|'m)(?: back)? home$/i, "I'm home"],
  [/^leave(?: (?:home|the house|for work))?$/i, "I'm leaving"],
  [/^(?:get to|arrive at|reach|am at) (?:the )?(?:work|office)$/i, "I'm at work"],
  [/^(?:get (?:in|into) (?:the|my) car|start driving|drive)$/i, "I'm driving"],
  [/^(?:go to (?:bed|sleep)|am going to (?:bed|sleep))$/i, 'good night'],
  [/^(?:wake up|get up)$/i, 'good morning'],
];
/** The same moments in Slovak, and what you say instead. */
const MOMENTS_SK: [RegExp, string][] = [
  [/^(?:pr[ií]dem|vr[aá]tim sa|som)(?: zase)? domov$|^som doma$/i, 'som doma'],
  [/^(?:od[ií]dem|odch[aá]dzam)(?: z domu| do pr[aá]ce)?$/i, 'odchádzam'],
  [/^(?:pr[ií]dem|som) (?:do pr[aá]ce|v pr[aá]ci)$/i, 'som v práci'],
  [/^(?:sadnem(?: si)? do auta|za[čc]nem [šs]of[eé]rova[ťt]|[šs]of[eé]rujem)$/i, 'šoférujem'],
  [/^(?:idem spa[ťt]|idem do postele)$/i, 'dobrú noc'],
  [/^(?:vstanem|zobud[ií]m sa)$/i, 'dobré ráno'],
];
// These put another app in front of Ultron, and Android lets nothing in the background open a second one.
const LEAVES = /^(?:open|settings|playthis|call)$/;

/**
 * The instant commands in one sentence, or null when part of it is none. Speech has no commas, so any
 * word may start the next one; the shortest reading wins ("open netflix volume 40" is two).
 */
export function splitSteps(text: string): string[] | null {
  const all = text.trim().split(/\s+/);
  if (all.length > 40) return null;
  const dead = new Set<number>();
  const from = (i: number): string[] | null => {
    while (i < all.length && /^(?:and|then|also|a|potom|aj|,|;)$/i.test(all[i])) i++;
    if (i >= all.length) return [];
    if (dead.has(i)) return null;
    for (let j = i + 1; j <= Math.min(all.length, i + 24); j++) {
      const step = all.slice(i, j).join(' ').replace(/[,;.]+$/, '');
      const rest = parseCommand(step) && from(j);
      if (rest) return [step, ...rest];
    }
    dead.add(i);
    return null;
  };
  const steps = from(0);
  return steps?.length ? steps : null;
}

/** "When I say X, do Y and Z" in its forms: the phrase and what follows it. */
function define(text: string): { say: string; steps: string[] } | { bad: string } | null {
  const after = text.match(/^(.+?),? when(?:ever)? i say (?:"|“)?(.{2,40}?)(?:"|”)?$/i)
    ?? text.match(/^(.+?),? ke[ďd] poviem (?:"|“)?(.{2,40}?)(?:"|”)?$/i);
  if (after && !/^(?:when|ke[ďd])/i.test(text)) {
    const steps = splitSteps(after[1]);
    if (steps) return { say: after[2], steps };
  }
  let say: ((phrase: string) => string | null) | null = null, rest = '';
  let m = text.match(/^(?:when(?:ever)?|if|every time) i say (.+)$/i)
    ?? text.match(/^(?:make|create|add|set up) (?:a |an )?(?:new )?routine (?:called |named |for )?(.+)$/i)
    ?? text.match(/^ke[ďd] poviem (.+)$/i)
    ?? text.match(/^(?:vytvor|pridaj|nastav) rutinu (?:s n[aá]zvom |nazvan[uú] )?(.+)$/i);
  if (m) [say, rest] = [(x) => x, m[1]];
  else if ((m = text.match(/^(?:when(?:ever)?|every time) i(?: |(?='m))(.+)$/i))) [say, rest] = [(x) => MOMENTS.find(([r]) => r.test(x))?.[1] ?? null, m[1]];
  else if ((m = text.match(/^ke[ďd] (.+)$/i))) [say, rest] = [(x) => MOMENTS_SK.find(([r]) => r.test(x))?.[1] ?? null, m[1]];
  if (!say) return null;
  // The phrase ends at the first place where everything after it is commands.
  const all = rest.split(/\s+/);
  for (let i = 1; i <= Math.min(8, all.length - 1); i++) {
    const phrase = say(all.slice(0, i).join(' ').replace(/^["“]|["”]?[,:;]?["”]?$/g, ''));
    const steps = phrase && splitSteps(all.slice(i).join(' ').replace(/^(?:to|do|that does|tak|urob|sprav)\s+/i, ''));
    if (phrase && steps) return { say: phrase, steps };
  }
  // With commas we can tell which part is no command. Only then: other sentences like this are for the AI.
  const parts = rest.split(/\s*[,;]\s*(?:and |then |a |potom )*/).filter(Boolean);
  const phrase = say(parts[0].replace(/["“”]/g, ''));
  const wrong = parts.slice(1).flatMap((x) => (splitSteps(x) ? [x] : x.split(/\s+(?:and|then|a|potom)\s+/)));
  if (!phrase || wrong.length < 2 || !wrong.some((x) => splitSteps(x))) return null;
  return { bad: wrong.find((x) => !splitSteps(x)) ?? '' };
}

const list = (steps: string[]) => (steps.length < 2 ? steps.join() : `${steps.slice(0, -1).join(', ')} and ${steps[steps.length - 1]}`);
const leaves = (step: string) => LEAVES.test(parseCommand(step)?.action ?? '');

/** Makes, runs, lists and deletes routines. What Ultron says, or null when the sentence is something else. */
export async function routineCommand(said: string, still = () => true, lang = ''): Promise<string | null> {
  const text = clean(said), items = load();
  const sk = lang === 'sk-SK';
  const t = (en: string, skText: string) => (sk ? skText : en);
  const same = (phrase: string) => items.find((r) => key(r.say) === key(phrase));

  const run = same(text);
  if (run) {
    const answers: string[] = [];
    for (const step of run.steps) {
      if (!still()) break; // you spoke again or tapped stop
      const command = parseCommand(step);
      answers.push((command && (await runCommand(command, lang))) || t(`I couldn’t do this: ${step}.`, `Toto som nevedel urobiť: ${step}.`));
    }
    return answers.join(' ');
  }

  if (/^(?:(?:what(?:'s| are)|list|show(?: me)?|read) )?(?:all )?my routines$/i.test(text) || /^what routines (?:do i have|are there)$/i.test(text)
    || /^(?:ak[eé] (?:m[aá]m )?rutiny|moje rutiny|uk[aá][žz](?: mi)? (?:moje )?rutiny|zoznam rut[ií]n)$/i.test(text))
    return items.length
      ? t(`You have ${items.length === 1 ? 'one routine' : `${items.length} routines`}: ${items.map((r) => `“${r.say}”`).join(', ')}.`,
          `Máš ${items.length === 1 ? 'jednu rutinu' : `${items.length} rutín`}: ${items.map((r) => `“${r.say}”`).join(', ')}.`)
      : t('You have no routines yet. Say, for example: when I say movie time, volume 40 and open Netflix.',
          'Zatiaľ nemáš žiadne rutiny. Povedz napríklad: keď poviem filmový čas, hlasitosť 40 a otvor Netflix.');
  if (/^(?:delete|remove|forget) all(?: of)?(?: my)? routines$/i.test(text) || /^(?:zma[žz]|vyma[žz]|zabudni) v[šs]etky(?: moje)? rutiny$/i.test(text)) {
    save([]);
    return items.length ? t('Done. All your routines are gone.', 'Hotovo. Všetky tvoje rutiny sú preč.') : t('You have no routines.', 'Nemáš žiadne rutiny.');
  }
  let m = text.match(/^(?:delete|remove|forget) (?:the |my )?(?:routine (.+)|(.+?) routine)$/i)
    ?? text.match(/^(?:zma[žz]|vyma[žz]|zabudni) (?:rutinu (.+)|(.+?) rutinu)$/i);
  if (m) {
    const gone = same(m[1] ?? m[2]);
    if (!gone) return items.length
      ? t(`I have no routine called “${m[1] ?? m[2]}”. You have: ${items.map((r) => r.say).join(', ')}.`,
          `Nemám rutinu “${m[1] ?? m[2]}”. Máš: ${items.map((r) => r.say).join(', ')}.`)
      : t('You have no routines.', 'Nemáš žiadne rutiny.');
    save(items.filter((r) => r !== gone));
    return t(`Deleted the routine “${gone.say}”.`, `Rutina “${gone.say}” je zmazaná.`);
  }
  m = text.match(/^what (?:does|do|happens when i say|is in|'s in) (?:the |my )?(.+?)(?: routine)?(?: do)?$/i)
    ?? text.match(/^[čc]o (?:rob[ií]|urob[ií]|sa stane ke[ďd] poviem) (?:rutina )?(.+?)(?: rutina)?$/i);
  const about = m && same(m[1]);
  if (about) return t(`“${about.say}” does this: ${list(about.steps)}.`, `“${about.say}” urobí toto: ${list(about.steps)}.`);

  const made = define(text);
  if (!made) return null;
  if ('bad' in made) return t(`I can’t do “${made.bad}” in a routine yet. Its steps are instant commands, like “volume 40”, “turn on the flashlight” or “open Maps”.`,
    `“${made.bad}” v rutine ešte neviem. Kroky sú okamžité príkazy, napríklad “hlasitosť 40”, “zapni baterku” alebo “otvor Mapy”.`);
  const { say } = made;
  if (key(say).length < 2 || parseCommand(say)) return t(`“${say}” is already a command. Pick another phrase for the routine.`,
    `“${say}” už je príkaz. Vyber pre rutinu inú frázu.`);
  const last = made.steps.filter(leaves);
  if (last.length > 1) return t(`A routine can open one app, because Android stops me once another app is in front. Choose one of these: ${list(last)}.`,
    `Rutina môže otvoriť jednu aplikáciu, lebo Android ma zastaví, keď je vpredu iná appka. Vyber jednu z týchto: ${list(last)}.`);
  const steps = [...made.steps.filter((s) => !leaves(s)), ...last];
  const old = same(say);
  if (!old && items.length >= MOST) return t(`You have ${MOST} routines, which is the most I keep. Delete one first.`,
    `Máš ${MOST} rutín, viac si ich nedržím. Najprv jednu zmaž.`);
  save([...items.filter((r) => r !== old), { say, steps }]);
  return sk
    ? `${old ? 'Zmenené' : 'Uložené'}. “${say}” urobí toto: ${list(steps)}.`
    : `${old ? 'Changed' : 'Saved'}. “${say}” will do this: ${list(steps)}.`;
}
