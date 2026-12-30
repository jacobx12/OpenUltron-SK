import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { tr } from '../lib/ui';
import { ArrowLeft, AudioLines, ChevronRight, CircleHelp, ExternalLink, Heart, KeyRound, MessageSquareText, Monitor, Palette, type LucideIcon } from 'lucide-react';
import { cloudNames, errorText, openKeyPage } from '../lib/brain';
import { onWebPhone, type PhoneLink } from '../lib/phone';
import { NOTES, type Notes } from '../lib/releaseNotes';
import type { License } from '../lib/license';
import type { Settings } from '../pages/UltronPage';
import { OtherAi, PhoneLinkSettings, WebLinkSettings } from './PhoneLink';
import { GemmaStep, KeyStep, SETUP_CSS, useGemma } from './PhoneSetup';
import { UpdateRow, type UpdateState } from './PhoneUpdate';

/**
 * Settings on the phone, laid out like Android's own: a short menu with the current value under
 * each name, every topic on its own page, and "About and help" last. The PC keeps its drawer.
 */
export type SettingsPage = 'menu' | 'ai' | 'gemma' | 'other' | 'pc' | 'voice' | 'talk' | 'look' | 'support' | 'about' | 'help' | 'notes';
const PARENT: Partial<Record<SettingsPage, SettingsPage>> = { gemma: 'ai', other: 'ai', help: 'about', notes: 'about' };
/** Where "back" goes; null closes Settings. */
export const pageBefore = (page: SettingsPage): SettingsPage | null => (page === 'menu' ? null : PARENT[page] ?? 'menu');

const makeTitles = (): Record<SettingsPage, string> => ({
  menu: tr("Settings"),
  ai: tr("AI and keys"),
  gemma: tr("Gemma on this phone"),
  other: tr("Another AI"),
  pc: tr("Your PC"),
  voice: tr("Voice and language"),
  talk: tr("Conversation"),
  look: tr("Look and theme"),
  support: tr("Support Ultron"),
  about: tr("About and help"),
  help: tr("What you can say"),
  notes: tr("What’s new"),
});
const makeLangs = (): Record<Settings['lang'], string> => ({
  'en-IN': tr("English (India)"),
  'en-GB': tr("English (UK)"),
  'en-US': tr("English (US)"),
  'hi-IN': tr("Hindi"),
  'pt-BR': tr("Português (Brasil)"),
  'es-ES': tr("Español"),
  'it-IT': tr("Italiano"),
  'sk-SK': tr("Slovenčina"),
});
type LookId = Settings['orb'] | 'humanoid';
const makeLooks = (): [LookId, string, string][] => [
  ['neural', tr("Neural orb"), tr("The red orb that reacts to everything. Ultron’s own")],
  ['classic', tr("Web orb"), tr("A glowing web. Lighter, for older phones")],
  ['humanoid', tr("Humanoid"), tr("The hologram, full screen")],
];
const lookOf = (s: Settings): LookId => (s.look === 'humanoid' ? 'humanoid' : s.orb);
const makeHelp = (): [title: string, text: string, say?: string][] => [
  [tr("Talk to it"), tr("Tap the orb and speak, or type below."), tr("What’s the weather in Pune?")],
  [tr("Quick commands"), tr("Alarms, timers, music, volume, calls and opening apps work at once, without an AI key."), tr("Set a timer for 10 minutes")],
  [tr("Show it something"), tr("Tap the camera, point it at a menu, a plant or a page, and ask."), tr("Translate this")],
  [tr("Let it use your apps"), tr("Tap the crosshair and say the task. Pilot asks before it posts, sends, buys or deletes, and STOP ends it."), tr("Open the calculator and work out 5 plus 4")],
  [tr("Memory"), tr("It keeps what you tell it on this phone."), tr("Remember that I park on level 3")],
  [tr("Change the look"), tr("Tap the figure at the top, or say it."), tr("Humanoid mode")],
  [tr("With your PC"), tr("When it’s linked, your PC gets the commands. Add “on my phone” to do them here."), tr("Set an alarm for 7 on my phone")],
];

const WEB_HELP = ['Talk to it', 'Show it something']; // the rest needs the Android app

type Props = {
  onTeam?: () => void;
  page: SettingsPage;
  onPage: (p: SettingsPage | null) => void;
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  onReset: () => void;
  onLook: (look: Settings['look'], orb: Settings['orb']) => void;
  accents: Record<Settings['accent'], { label: string; c: string }>;
  pcVoices: readonly (readonly [id: string, name: string])[];
  phoneVoices: SpeechSynthesisVoice[];
  link: PhoneLink;
  linked: boolean; // the PC answers right now
  onLink: (l: PhoneLink) => void;
  onSave: (l: PhoneLink) => void;
  onScan: () => void;
  onForget: () => void;
  adhd: boolean | null; // null: kept on the PC, which isn't there
  onAdhd: (on: boolean) => void;
  supporter: License | null;
  onKey: (key: string) => Promise<boolean>;
  onSupport: () => void;
  updates: UpdateState;
};

export function PhoneSettings(p: Props) {
  const { page, onPage: go, settings: s, update, link } = p;
  const TITLES = makeTitles();
  const LANGS = makeLangs();
  const LOOKS = makeLooks();
  const HELP = makeHelp();
  const web = onWebPhone(); // the PC has the AI and its keys
  const gemma = useGemma();
  const title = useRef<HTMLHeadingElement>(null);
  const body = useRef<HTMLElement>(null);
  useEffect(() => {
    if (body.current) body.current.scrollTop = 0;
    title.current?.focus({ preventScroll: true }); // a screen reader says where you are
  }, [page]);

  const clouds = cloudNames(link);
  const version = p.updates.mine.split('-')[0];
  const found = p.updates.update?.version;
  const male = s.kokoroVoice[1] === 'm';
  const voiceName = !p.linked || s.engine !== 'browser' ? (male ? tr("Male") : tr("Female")) : tr("Phone voice");

  return (
    <aside ref={body} className="jv-drawer ps" role="dialog" aria-modal="true" aria-labelledby="ps-title">
      <style>{SETUP_CSS + CSS}</style>
      <header className="ps-head">
        <button className="ph-ico" onClick={() => go(pageBefore(page))} aria-label={page === 'menu' ? tr("Close settings") : tr("Back")}><ArrowLeft size={24} /></button>
        <h2 id="ps-title" ref={title} tabIndex={-1}>{TITLES[page]}</h2>
      </header>
      <div className="ps-page" key={page}>
        {page === 'menu' && (
          <>
            <Card>
              {!web && <Row icon={KeyRound} name={tr("AI and keys")} now={clouds.join(', ') || (gemma?.state === 'ready' ? tr("Gemma on this phone") : tr("Add a free key"))} onClick={() => go('ai')} />}
              {p.onTeam && <Row icon={MessageSquareText} name={tr("Agent team")} now={tr("Models and API")} onClick={p.onTeam} />}
              <Row icon={Monitor} name={tr("Your PC")} now={!web && link.standalone ? tr("Not used") : p.linked ? tr("Linked") : (web || link.address) && link.key ? tr("Not answering") : tr("Not linked yet")} onClick={() => go('pc')} />
            </Card>
            <Card>
              <Row icon={AudioLines} name={tr("Voice and language")} now={`${voiceName}, ${LANGS[s.lang]}`} onClick={() => go('voice')} />
              <Row icon={MessageSquareText} name={tr("Conversation")} now={s.callMe ? tr("{style} replies, calls you {name}", { style: s.replyStyle === 'short' ? tr("Short") : tr("Detailed"), name: s.callMe }) : tr("{style} replies", { style: s.replyStyle === 'short' ? tr("Short") : tr("Detailed") })} onClick={() => go('talk')} />
              <Row icon={Palette} name={tr("Look and theme")} now={`${LOOKS.find(([l]) => l === lookOf(s))?.[1]}, ${p.accents[s.accent].label}`} onClick={() => go('look')} />
            </Card>
            <Card>
              <Row icon={Heart} name={tr("Support Ultron")} now={p.supporter ? tr("Thank you, {who}", { who: p.supporter.who }) : tr("Ultron is free. Help keep it going")} onClick={() => go('support')} />
              <Row icon={CircleHelp} name={tr("About and help")} now={web ? tr("What you can say, privacy, source code") : found ? tr("Version {version} is ready for you", { version: found }) : tr("Version {version}", { version })} dot={!!found} onClick={() => go('about')} />
            </Card>
          </>
        )}

        {page === 'ai' && (
          <>
            <div className="pu ps-pu"><KeyStep link={link} onSave={p.onSave} /></div>
            <Card>
              <Row name={tr("Gemma on this phone")} now={gemma?.state === 'ready' ? tr("Ready, works without internet") : tr("Private and free, no key. 2.5 GB")} onClick={() => go('gemma')} />
              <Row name={tr("Another AI")} now={link.cloudKey ? tr("Key added") : tr("Any service with an OpenAI-style address")} onClick={() => go('other')} />
            </Card>
          </>
        )}
        {page === 'gemma' && <div className="pu ps-pu"><GemmaStep link={link} gemma={gemma} onSave={p.onSave} /></div>}
        {page === 'other' && <OtherAi link={link} onChange={p.onLink} onSave={p.onSave} />}

        {page === 'pc' && (
          <>
            {web ? (
              <WebLinkSettings link={link} linked={p.linked} onChange={p.onLink} onSave={p.onSave} onForget={p.onForget} />
            ) : (
              <PhoneLinkSettings link={link} linked={p.linked} onChange={p.onLink} onSave={p.onSave} onScan={p.onScan} onForget={p.onForget} />
            )}
            {p.linked && (
              <label>
                {tr("Your PC answers with")}
                <select value={s.model} onChange={(e) => update({ model: e.target.value as Settings['model'] })}>
                  <option value="ultron-free">{tr("Cloud first (fast, free)")}</option>
                  <option value="qwen3.5:2b">{tr("Its own AI only (private, slower)")}</option>
                </select>
              </label>
            )}
          </>
        )}

        {page === 'voice' && (
          <>
            <label>
              {tr("Language you speak")}
              <select value={s.lang} onChange={(e) => update({ lang: e.target.value as Settings['lang'] })}>
                {(Object.keys(LANGS) as Settings['lang'][]).map((l) => <option key={l} value={l}>{LANGS[l]}</option>)}
              </select>
            </label>
            {p.linked && (
              <label>
                {tr("Voice engine")}
                <select value={s.engine} onChange={(e) => update({ engine: e.target.value as Settings['engine'] })}>
                  <option value="ultron">{tr("Ultron (deep, metallic)")}</option>
                  <option value="browser">{tr("Phone voice (instant)")}</option>
                  <option value="kokoro">{tr("Kokoro (your PC, about 3 s per sentence)")}</option>
                </select>
              </label>
            )}
            {!p.linked && !web ? (
              <Pick name={tr("Voice")} now={male ? 'bm_george' : 'bf_emma'} from={[['bm_george', tr("Male")], ['bf_emma', tr("Female")]]} onPick={(v) => update({ kokoroVoice: v })} />
            ) : s.engine === 'browser' ? (
              <label>
                {tr("Voice")}
                <select value={s.browserVoice} onChange={(e) => update({ browserVoice: e.target.value })}>
                  <option value="">{tr("Auto (best British voice)")}</option>
                  {p.phoneVoices.filter((v) => /^en/i.test(v.lang)).map((v) => <option key={v.name} value={v.name}>{v.name} · {v.lang}</option>)}
                </select>
              </label>
            ) : (
              <label>
                {tr("Voice")}
                <select value={s.kokoroVoice} onChange={(e) => update({ kokoroVoice: e.target.value })}>
                  {p.pcVoices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
            <label>
              <span>{tr("Speaking speed")} <output>{s.rate.toFixed(2)}×</output></span>
              <input type="range" min="0.7" max="1.5" step="0.05" value={s.rate} onChange={(e) => update({ rate: Number(e.target.value) })} />
            </label>
            <Card>
              <Switch name={tr("Say “Ultron” to start")} now={tr("Follow-ups within 30 seconds don’t need it")} on={s.wakeWord} onFlip={(on) => update({ wakeWord: on })} />
            </Card>
          </>
        )}

        {page === 'talk' && (
          <>
            <Pick name={tr("Replies")} now={s.replyStyle} from={[['short', tr("Short")], ['detailed', tr("Detailed")]]} onPick={(v) => update({ replyStyle: v })} />
            <label>
              {tr("Ultron calls you")}
              <input value={s.callMe} onChange={(e) => update({ callMe: e.target.value })} placeholder="sir" />
            </label>
            <label>
              {tr("Who made it, when someone asks")}
              <input value={s.creator} onChange={(e) => update({ creator: e.target.value })} placeholder={tr("Your name")} />
              <small>{tr("Stays on this phone.")}</small>
            </label>
            {p.adhd !== null && (
              <Card>
                <Switch name={tr("ADHD mode")} now={tr("Short answers, the next step first, one step at a time. Kept on your PC")} on={p.adhd} onFlip={p.onAdhd} />
              </Card>
            )}
          </>
        )}

        {page === 'look' && (
          <>
            <fieldset>
              <legend>{tr("Your default look")}</legend>
              <Card>
                {LOOKS.filter(([l]) => !web || l !== 'humanoid').map(([l, name, about]) => (
                  <label key={l} className="ps-row">
                    <span><b>{name}</b><small>{about}</small></span>
                    <input type="radio" name="look" checked={lookOf(s) === l} onChange={() => p.onLook(l === 'humanoid' ? 'humanoid' : 'orb', l === 'humanoid' ? s.orb : l)} />
                  </label>
                ))}
              </Card>
            </fieldset>
            {!web && <p className="jv-hint">{tr("Ultron opens with this one. Say “humanoid mode” or “orb mode”, or tap the figure at the top, to change it for now.")}</p>}
            <fieldset>
              <legend>{tr("Colour")} <output>{p.accents[s.accent].label}</output></legend>
              <div className="jv-swatches">
                {(Object.keys(p.accents) as Settings['accent'][]).map((k) => (
                  <button key={k} className={s.accent === k ? 'on' : ''} style={{ '--sw': p.accents[k].c } as CSSProperties} onClick={() => update({ accent: k })} aria-label={p.accents[k].label} aria-pressed={s.accent === k} />
                ))}
              </div>
            </fieldset>
          </>
        )}

        {page === 'support' && <Support supporter={p.supporter} onKey={p.onKey} onSupport={p.onSupport} />}

        {page === 'about' && (
          <>
            {!web && <UpdateRow s={p.updates} />}
            <Card>
              {!web && <Row name={tr("What’s new")} now={tr("What changed in each version")} onClick={() => go('notes')} />}
              <Row name={tr("What you can say")} now={tr("Examples for everything Ultron does")} onClick={() => go('help')} />
            </Card>
            <Links from={[['problem', tr("Report a problem"), tr("Opens GitHub. Never post your AI keys")], ['privacy', tr("Privacy"), tr("What leaves your phone, and where it goes")], ['star', tr("Source code"), tr("Open source, by Nitish and contributors")]]} />
            <h3>{tr("Credits")}</h3>
            <Links from={[['instagram', tr("Made by Nitish"), tr("@mrashwathama on Instagram")], ...(web ? [] : [['credits', tr("Open projects"), tr("What Pilot builds on")] as ['credits', string, string]])]} />
            <Reset onReset={p.onReset} />
          </>
        )}
        {page === 'help' && (
          <Card>
            {HELP.filter(([name]) => !web || WEB_HELP.includes(name)).map(([name, text, say]) => (
              <div key={name} className="ps-text">
                <b>{name}</b>
                <p>{text}</p>
                {say && <q>{say}</q>}
              </div>
            ))}
          </Card>
        )}
        {page === 'notes' && (
          <>
            {NOTES.map((n) => (
              <section key={n.version} aria-labelledby={`v${n.version}`}>
                <h3 id={`v${n.version}`}>{tr("Version")} {n.version}{n.version === version && <small>{tr("You have this one")}</small>}</h3>
                <Card><Changes notes={n} /></Card>
              </section>
            ))}
            <Links from={[['releases', tr("All versions"), tr("On GitHub")]]} />
          </>
        )}
      </div>
    </aside>
  );
}

/** Once after an update: what the new version brings. */
export function WhatsNew({ notes, onClose }: { notes: Notes; onClose: () => void }) {
  return (
    <div className="ph-scrim up-over" onClick={onClose}>
      <style>{CSS}</style>
      <section className="ph-sheet ps-new" role="dialog" aria-modal="true" aria-labelledby="ps-new" onClick={(e) => e.stopPropagation()}>
        <h2 id="ps-new">{tr("What’s new in")} {notes.version}</h2>
        <div className="ps-scroll" tabIndex={0} role="group" aria-label={tr("Changes")}><Changes notes={notes} /></div>
        <button className="ph-start" autoFocus onClick={onClose}>{tr("Got it")}</button>
      </section>
    </div>
  );
}

const Changes = ({ notes }: { notes: Notes }) => notes.items.map(([name, text]) => <div key={name} className="ps-text"><b>{tr(name)}</b><p>{tr(text)}</p></div>);
const Card = ({ children }: { children: ReactNode }) => <div className="ps-card">{children}</div>;

function Row({ icon: Icon, name, now, dot, out, onClick }: { icon?: LucideIcon; name: string; now: string; dot?: boolean; out?: boolean; onClick: () => void }) {
  return (
    <button className="ps-row" onClick={onClick}>
      {Icon && <Icon size={24} strokeWidth={1.75} aria-hidden />}
      <span><b>{name}</b><small className={dot ? 'on' : ''}>{now}</small></span>
      {out ? <ExternalLink size={18} aria-hidden /> : <ChevronRight size={20} aria-hidden />}
    </button>
  );
}

function Switch({ name, now, on, onFlip }: { name: string; now: string; on: boolean; onFlip: (on: boolean) => void }) {
  return (
    <label className="ps-row">
      <span><b>{name}</b><small>{now}</small></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onFlip(e.target.checked)} />
    </label>
  );
}

/** One of two: both are in sight, one tap. */
function Pick<T extends string>({ name, now, from, onPick }: { name: string; now: T; from: [T, string][]; onPick: (v: T) => void }) {
  return (
    <div className="ps-pick">
      <span>{name}</span>
      <div className="ph-tabs pl-mode" role="group" aria-label={name}>
        {from.map(([v, label]) => <button key={v} aria-pressed={now === v} onClick={() => onPick(v)}>{label}</button>)}
      </div>
    </div>
  );
}

function Links({ from }: { from: [page: Parameters<typeof openKeyPage>[0], name: string, now: string][] }) {
  const [note, setNote] = useState('');
  return (
    <>
      <Card>
        {from.map(([page, name, now]) => <Row key={page} out name={name} now={now} onClick={() => (setNote(''), void openKeyPage(page).catch((e) => setNote(errorText(e))))} />)}
      </Card>
      {note && <p className="jv-hint" role="alert">{note}</p>}
    </>
  );
}

function Reset({ onReset }: { onReset: () => void }) {
  const [step, setStep] = useState<'' | 'ask' | 'done'>('');
  if (step !== 'ask')
    return (
      <>
        <button className="jv-reset" onClick={() => setStep('ask')}>{tr("Reset settings")}</button>
        {step && <p className="jv-hint" role="status">{tr("Done. Everything is back to how it came.")}</p>}
      </>
    );
  return (
    <div className="ps-ask" role="alertdialog" aria-label={tr("Reset settings?")}>
      <p>{tr("Voice, language, conversation, look and colour go back to how they came. Your AI keys, PC link and memory stay.")}</p>
      <button className="jv-reset jv-go" onClick={() => (onReset(), setStep('done'))}>{tr("Yes, reset")}</button>
      <button className="jv-reset" autoFocus onClick={() => setStep('')}>{tr("Cancel")}</button>
    </div>
  );
}

function Support({ supporter, onKey, onSupport }: { supporter: Props['supporter']; onKey: Props['onKey']; onSupport: () => void }) {
  const [key, setKey] = useState('');
  const [bad, setBad] = useState(false);
  return (
    <>
      <p className="jv-hint">{tr("Ultron is free and open source. A small tip pays for the time that goes into it.")}</p>
      <button className="jv-reset jv-go" onClick={onSupport}>{tr("Support Ultron")}</button>
      {supporter ? (
        <p className="jv-hint">{tr("Thank you,")} {supporter.who}{tr(". New features reach you first")}{supporter.exp < '2090' ? `, until ${supporter.exp}` : ''}.</p>
      ) : (
        <form onSubmit={(e) => (e.preventDefault(), void onKey(key).then((ok) => setBad(!ok)))}>
          <label>
            {tr("Supporter key")}
            <input value={key} onChange={(e) => (setKey(e.target.value), setBad(false))} placeholder={tr("PRO1....")} spellCheck={false} autoCapitalize="none" />
          </label>
          <button className="jv-reset" disabled={!key.trim()}>{tr("Add key")}</button>
          <p className="jv-hint" role="status">
            {bad ? tr("That key is not valid, or it has run out.") : tr("Supporters get new features about six weeks before everyone else. Everything else stays free.")}
          </p>
        </form>
      )}
    </>
  );
}

const CSS = `
.jv-phone .jv-drawer.ps{position:fixed;inset:0;z-index:10;display:block;color-scheme:dark;padding-top:0;animation:ps-in .22s cubic-bezier(.2,.8,.2,1)}
.ps-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:8px;max-width:640px;margin:0 auto;padding:max(env(safe-area-inset-top),36px) 0 14px;background:#0d0404}
.ps-head .ph-ico{flex:none;margin-left:-10px}
.jv-phone .ps-head h2{flex:1;min-width:0;line-height:1.15;outline:none;overflow-wrap:anywhere}
.ps-page{display:flex;flex-direction:column;gap:22px;max-width:640px;margin:0 auto;padding-top:6px;animation:ps-in .22s cubic-bezier(.2,.8,.2,1)}
@keyframes ps-in{from{opacity:0;transform:translateX(24px)}}
.ps-card{overflow:hidden;border:1px solid var(--edge);border-radius:24px;background:#1d0b0b}
.ps-card>*+*{border-top:1px solid var(--edge)}
.jv-phone .jv-drawer .ps-row{display:flex;flex-direction:row;align-items:center;gap:18px;width:100%;min-height:72px;padding:12px 18px;border-width:0;background:none;color:var(--text);text-align:left;font:400 16px/1.35 "Geist Variable",sans-serif}
.ps-card>.ps-row+.ps-row{border-top:1px solid var(--edge)!important}
.ps-row:active{background:rgba(255,255,255,.07)}
.ps-row:focus-visible{outline-offset:-3px}
.ps-row>svg{flex:none;color:var(--muted)}.ps-row>svg:first-child{color:color-mix(in srgb,var(--acc) 62%,#fff)}
.ps-row span{flex:1;min-width:0}.ps b,.ps-new b{font-weight:500}.ps-row b{display:block;font-size:17px}
.ps small{display:block;margin-top:2px;font-size:14px;line-height:1.4;color:var(--muted);overflow-wrap:anywhere}
.ps small.on{color:var(--text)}.ps small.on::before{content:"";display:inline-block;width:8px;height:8px;margin-right:8px;border-radius:50%;background:var(--acc)}
.ps legend output{float:none;margin-left:10px;font-size:15px;font-weight:400;color:var(--muted)}
.ps-pick{display:flex;flex-direction:column;gap:8px;font-size:15px;color:var(--muted)}
.ps-pick .ph-tabs button,.ps .pl-mode button{min-width:0;padding-inline:8px;overflow-wrap:anywhere}
.ps input[type=radio]{flex:none;width:24px;height:24px;margin:0;accent-color:var(--acc)}
.ps-text{padding:16px 18px;font-size:16px;line-height:1.45}.ps-text b{font-size:17px}
.ps-text p{margin:4px 0 0;color:var(--muted);text-wrap:pretty}.ps-text q{display:block;margin-top:8px;color:var(--text)}
.ps h3{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 12px;margin:0 0 10px;font:500 18px/1.3 "Geist Variable",sans-serif;color:var(--text)}
.ps h3 small{margin:0}
.ps form,.ps-ask{display:flex;flex-direction:column;gap:14px}.ps-ask p{margin:0;font-size:16px;line-height:1.45;color:var(--text)}
.ps .jv-hint{margin:0}.ps .jv-reset{flex:none}
.jv-phone .jv-drawer .pu.ps-pu{position:static;padding:0;overflow:visible;background:none}
.jv-phone .ps-new{height:auto;max-height:86dvh;padding:28px 0 max(env(safe-area-inset-bottom),20px)}
.ps-new h2{margin:0;padding:0 24px 8px;font:400 26px/1.2 "Geist Variable",sans-serif;letter-spacing:-.02em}
.ps-scroll{flex:1;min-height:0;overflow-y:auto;padding:0 6px;margin-bottom:14px}.ps-scroll>*+*{border-top:1px solid var(--edge)}
.ps-new .ph-start{flex:none}
/* narrow phones, big text: the colours wrap */
.jv-phone .ps .jv-swatches{flex-wrap:wrap;justify-content:flex-start;gap:12px}
@media (prefers-reduced-motion:reduce){.jv-phone .jv-drawer.ps,.ps-page{animation:none}}
`;
