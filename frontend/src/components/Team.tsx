import { useState, useRef, useEffect } from 'react';
import { Users, X, Plus, Check, ArrowUp, Copy, Square, Play, RotateCw, Trash2 } from 'lucide-react';
import { authHeaders } from '../lib/api';
import { hub, isSynced } from '../lib/phone';
import { useDialogFocus } from '../lib/useDialogFocus';
import './team.css';

type Agent = { provider: string; model: string; role: string };
type Provider = { id: string; ready: boolean; temporary: boolean; can_set: boolean; default: string };
type Event = {
  stage: string;
  agent?: number;
  running?: number[];
  text?: string;
  error?: string;
  contributors?: number;
  failed?: number[];
};
const names: Record<string, string> = {
  ollama: 'Ollama',
  omniroute: 'OmniRoute',
  openrouter: 'OpenRouter',
  gemini: 'Google Gemini',
  nvidia: 'NVIDIA',
  openai: 'OpenAI',
  claude: 'Claude',
  glm: 'GLM',
  deepseek: 'DeepSeek',
  custom: 'Custom API',
};
const modelId = /^[a-zA-Z0-9][a-zA-Z0-9_./:+@-]{0,159}$/;
const valid = (m: string) => modelId.test(m) && !/^(sk-|nvapi-|AIza|AQ\.)/.test(m);
async function request(path: string, signal: AbortSignal, body?: object) {
  if (!isSynced()) throw Error('offline');
  const r = await fetch(hub() + '/v1/ultron/team/' + path, {
    method: body ? 'POST' : 'GET',
    signal,
    cache: 'no-store',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) {
    const data = await r.json().catch(() => ({}));
    throw Error(typeof data.detail === 'string' ? data.detail : 'HTTP ' + r.status);
  }
  return r;
}

export async function* readBoard(stream: ReadableStream<Uint8Array>): AsyncGenerator<Event> {
  const reader = stream.getReader(),
    decoder = new TextDecoder();
  let pending = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split('\n');
      pending = lines.pop()!;
      for (const line of lines) if (line.trim()) yield JSON.parse(line);
      if (done) {
        if (pending.trim()) yield JSON.parse(pending);
        break;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export function Team({
  lang,
  localOnly,
  initial = '',
  onClose,
}: {
  lang: string;
  localOnly: boolean;
  initial?: string;
  onClose: () => void;
}) {
  const sk = lang === 'sk-SK';
  const t = (a: string, b: string) => (sk ? a : b);
  const title = t('Tím agentov', 'Agent team');
  const key = 'ultron.team.v1' + (localOnly ? '.local' : '');
  const roles = sk
    ? ['Koordinátor', 'Analytik', 'Oponent', 'Vývojár', 'Tester', 'Editor']
    : ['Coordinator', 'Analyst', 'Critic', 'Developer', 'Tester', 'Editor'];
  const stages: Record<string, string> = {
    plan: t('Plán', 'Plan'),
    work: t('Návrhy', 'Drafts'),
    review: t('Vzájomná kontrola', 'Peer review'),
    final: t('Spoločná odpoveď', 'Team answer'),
    end: t('Dokončené', 'Finished'),
  };
  const errors: Record<string, string> = {
    'HTTP 400': t('Model odmietol formát žiadosti.', 'Request format rejected.'),
    'HTTP 401': t('Neplatný kľúč API', 'Invalid key'),
    'HTTP 403': t('Chýba oprávnenie', 'Access denied'),
    'HTTP 404': t('Skontroluj ID modelu a adresu služby.', 'Check model ID and endpoint.'),
    'HTTP 429': t('Limit požiadaviek alebo kreditu', 'Rate or credit limit'),
    offline: t('Najprv pripoj telefón k PC.', 'Link the phone to your PC first.'),
    owner: t('Vyžaduje sa odomknuté okno vlastníka.', 'Use the owner window.'),
    key: t('Chýba kľúč API.', 'Missing API key.'),
    timeout: t('Čas vypršal', 'Timed out'),
    empty: t('Neplatná alebo prázdna odpoveď', 'Invalid or empty response'),
    local: t('Použi lokálny model Ollama.', 'Choose a local Ollama model.'),
    connection: t('Pripojenie zlyhalo', 'Connection failed'),
    all_failed: t('Žiadny agent nevrátil návrh.', 'No agent returned a draft.'),
    synthesis: t(
      'Spojenie návrhov zlyhalo. Návrhy zostali v diskusii.',
      'Synthesis failed. See the drafts below.',
    ),
    interrupted: t('Spojenie sa prerušilo.', 'The stream ended early.'),
  };
  const error = (msg: string) => errors[msg] || msg;
  const [agents, setAgents] = useState<Agent[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || 'null');
      if (
        Array.isArray(saved) &&
        saved.length >= 2 &&
        saved.length <= 6 &&
        saved.every(
          (a) => typeof a.role === 'string' && typeof a.model === 'string' && typeof a.provider === 'string',
        )
      )
        return saved.map(({ provider, model, role }) => ({ provider, model, role }));
    } catch {
      /* no previous team */
    }
    return roles.slice(0, 3).map((role) => ({ role, provider: 'ollama', model: '' }));
  });
  const [providers, setProviders] = useState<Provider[]>([]);
  const [models, setModels] = useState<Record<string, string[]>>({});
  const [checks, setChecks] = useState<Record<string, string>>({});
  const [task, setTask] = useState(initial);
  const [review, setReview] = useState(true);
  const [board, setBoard] = useState<Event[]>([]);
  const [roster, setRoster] = useState<Agent[]>([]);
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState(true);
  const [preset, setPreset] = useState<Agent[]>([]);
  const [secret, setSecret] = useState('');
  const [service, setService] = useState('');
  useEffect(() => {
    setSecret('');
    setService('');
  }, [agents]);
  const controller = useRef<AbortController | null>(null);
  const dialog = useDialogFocus<HTMLDivElement>(true);
  const output = useRef<HTMLDivElement>(null);
  const job = async (id: string, fn: (signal: AbortSignal) => Promise<void>) => {
    if (controller.current) return;
    const c = new AbortController();
    controller.current = c;
    setBusy(id);
    setMessage('');
    try {
      await fn(c.signal);
    } catch (e) {
      if (controller.current === c)
        setMessage(c.signal.aborted ? t('Zastavené', 'Stopped') : error((e as Error).message));
    } finally {
      if (controller.current === c) {
        controller.current = null;
        setBusy('');
      }
    }
  };
  const load = async (signal: AbortSignal) => {
    const data: Provider[] = await (await request('providers', signal)).json();
    const available = data.filter((p) => !localOnly || p.id === 'ollama');
    setProviders(available);
    const saved: Agent[] = await (await request('preset', signal)).json();
    if (signal.aborted) return;
    if (saved.length && saved.every((a) => available.some((p) => p.id === a.provider))) setPreset(saved);
    setAgents((old) =>
      old.map((a) =>
        a.model ? a : { ...a, model: available.find((p) => p.id === a.provider)?.default || '' },
      ),
    );
  };
  useEffect(() => {
    void job('load', load);
    return () => {
      controller.current?.abort();
      controller.current = null;
    };
  }, []);
  const [storageError, setStorageError] = useState(false);
  useEffect(() => {
    if (agents.some((a) => a.model && !valid(a.model))) return;
    try {
      localStorage.setItem(key, JSON.stringify(agents));
      setStorageError(false);
    } catch {
      setStorageError(true);
    }
  }, [agents, key]);
  const change = (i: number, patch: Partial<Agent>) =>
    setAgents((old) => old.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const target = (a: Agent) => a.provider + '/' + a.model;
  const ready = agents.every(
    (a) =>
      a.role.trim() &&
      valid(a.model) &&
      (!localOnly || !/[:@-]cloud($|[:.-])/i.test(a.model)) &&
      providers.some((p) => p.id === a.provider && p.ready),
  );
  const distinct = [...new Map(agents.map((a) => [target(a), a])).values()];
  const check = () =>
    job('test', async (signal) => {
      setChecks({});
      for (const a of distinct) {
        if (signal.aborted) return;
        const r = await (await request('check', signal, { provider: a.provider, model: a.model })).json();
        setChecks((old) => ({ ...old, [target(a)]: r.ok ? 'OK' : error(r.error) }));
      }
    });
  const list = (id: string) =>
    job('models', async (signal) => {
      const ids: string[] = await (await request('models/' + id, signal)).json();
      setModels((old) => ({ ...old, [id]: ids }));
      setMessage(
        ids.length
          ? t('Počet modelov', 'Models') + ' · ' + ids.length
          : t('Zadaj ID modelu ručne.', 'Enter a model ID manually.'),
      );
    });
  const setKey = (id: string, token: string) =>
    job('key', async (signal) => {
      await request('key/' + id, signal, { key: token.trim() });
      setSecret('');
      setService('');
      setChecks({});
      setModels({});
      await load(signal);
    });
  const run = () =>
    job('run', async (signal) => {
      setRoster(agents);
      setBoard([]);
      setCopied(false);
      setEditing(false);
      setSecret('');
      setService('');
      const r = await request('run', signal, { agents, task, lang, review, local_only: localOnly });
      if (!r.body) throw Error('interrupted');
      let done = false;
      for await (const ev of readBoard(r.body)) {
        if (signal.aborted) return;
        setBoard((b) => [...b, ev]);
        if (ev.stage === 'end') {
          done = true;
          if (ev.error) setMessage(error(ev.error));
        }
      }
      if (!done) throw Error('interrupted');
    });
  const last = board[board.length - 1];
  const final = board.find((e) => e.stage === 'final' && e.text)?.text;
  const max = agents.length * (review ? 2 : 1) + 3;
  const label = (i: number) => '#' + i + ' ' + roster[i - 1]?.role + ' · ' + roster[i - 1]?.model;
  const latest = [...board].reverse().find((e) => e.running);
  const waiting = latest?.running?.filter(
    (n) =>
      !board.some(
        (e) => e.stage === latest.stage && e.agent === n && board.indexOf(e) > board.indexOf(latest),
      ),
  );
  useEffect(() => {
    if (final) output.current?.scrollIntoView({ block: 'nearest' });
  }, [final]);
  return (
    <div className="ut-mask">
      <div className="ut" ref={dialog} role="dialog" tabIndex={-1} aria-modal="true" aria-label={title}>
        <header>
          <Users size={20} />
          <h2>{title}</h2>
          <button className="ut-close" onClick={onClose} aria-label={t('Zavrieť', 'Close')}>
            <X size={20} />
          </button>
        </header>
        <div className="ut-body">
          <button
            className="ut-config"
            disabled={!!busy}
            aria-expanded={editing}
            onClick={() => {
              setEditing((v) => !v);
              setSecret('');
              setService('');
            }}
          >
            {t('Agenti a kľúče API', 'Agents and API keys')} · {agents.length}/6 {editing ? '−' : '+'}
          </button>
          {editing && (
            <fieldset disabled={!!busy}>
              <p>
                {t(
                  'Prvý agent rozdelí prácu a zostaví odpoveď. Ďalším môžeš priradiť iný model alebo rovnaký model s inou rolou.',
                  'The first agent plans and combines the work. Choose different models or use the same one in several roles.',
                )}
              </p>
              {preset.length > 0 && (
                <button
                  onClick={() => {
                    setAgents(preset);
                    setChecks({});
                    setService('');
                    setSecret('');
                  }}
                >
                  {t('Načítať tím z CMD', 'Load CMD team')} · {preset.length}
                </button>
              )}
              {localOnly && (
                <p>{t('Lokálny režim · iba Ollama na tomto PC', 'Local mode · only Ollama on this PC')}</p>
              )}
              {!providers.length && !busy && (
                <button onClick={() => job('load', load)}>{t('Skúsiť znova', 'Try again')}</button>
              )}
              {agents.map((a, i) => {
                const p = providers.find((p) => p.id === a.provider);
                const status = checks[target(a)];
                const ids = models[a.provider];
                return (
                  <section key={i}>
                    <div className="ut-line">
                      <b>#{i + 1}</b>
                      <input
                        aria-label={t('Rola', 'Role') + ' ' + (i + 1)}
                        value={a.role}
                        maxLength={80}
                        onChange={(e) => change(i, { role: e.target.value })}
                      />
                      {!!i && (
                        <button
                          title={t('Presunúť na prvé miesto', 'Make coordinator')}
                          onClick={() => setAgents([a, ...agents.filter((_, j) => j !== i)])}
                        >
                          <ArrowUp size={16} />
                        </button>
                      )}
                      <button
                        title={t('Odstrániť', 'Remove')}
                        disabled={agents.length <= 2}
                        onClick={() => setAgents(agents.filter((_, j) => i !== j))}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                    <div className="ut-line">
                      <select
                        aria-label={t('Poskytovateľ', 'Provider') + ' ' + (i + 1)}
                        value={a.provider}
                        onChange={(e) =>
                          change(i, {
                            provider: e.target.value,
                            model: providers.find((v) => v.id === e.target.value)?.default || '',
                          })
                        }
                      >
                        {providers.map((v) => (
                          <option key={v.id} value={v.id}>
                            {names[v.id] || v.id}
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label={'Model ' + (i + 1)}
                        value={a.model}
                        onChange={(e) => change(i, { model: e.target.value.trim() })}
                        placeholder="ID model"
                        maxLength={160}
                        autoComplete="off"
                        spellCheck={false}
                      />
                    </div>
                    {ids?.length > 0 && (
                      <select
                        aria-label={t('Dostupné modely', 'Available models') + ' ' + (i + 1)}
                        value={ids.includes(a.model) ? a.model : ''}
                        onChange={(e) => change(i, { model: e.target.value })}
                      >
                        <option disabled value="">
                          {t('Vybrať zo zoznamu', 'Choose from list')}
                        </option>
                        {ids.map((id) => (
                          <option key={id}>{id}</option>
                        ))}
                      </select>
                    )}
                    <div className="ut-line ut-small">
                      {p?.ready ? (
                        <button onClick={() => list(a.provider)}>
                          <RotateCw size={13} />
                          {t('Načítať modely', 'Load models')}
                        </button>
                      ) : (
                        p && <em>{t('Chýba kľúč', 'Missing key')}</em>
                      )}
                      {p?.can_set && (
                        <button
                          onClick={() => {
                            setSecret('');
                            setService(i + '');
                          }}
                        >
                          {p.temporary ? t('Dočasný kľúč', 'Temporary key') : t('Kľúč API', 'API key')}
                        </button>
                      )}
                      {status && <strong className={status === 'OK' ? 'ut-ok' : 'ut-warn'}>{status}</strong>}
                    </div>
                    {p?.can_set && service === i + '' && (
                      <div>
                        <p>
                          {t(
                            'Platí pre celý tím na PC do vypnutia servera. Pôvodný kľúč ostane uložený bez zmeny.',
                            'Used by this team on this PC until the server stops. Existing keys stay unchanged.',
                          )}
                        </p>
                        <input
                          type="password"
                          autoComplete="new-password"
                          placeholder={names[a.provider] + ' API key'}
                          value={secret}
                          onChange={(e) => setSecret(e.target.value)}
                        />
                        <div className="ut-line">
                          <button disabled={!secret.trim()} onClick={() => setKey(a.provider, secret)}>
                            {t('Použiť', 'Use')}
                          </button>
                          {p.temporary && (
                            <button onClick={() => setKey(a.provider, '')}>{t('Odobrať', 'Remove')}</button>
                          )}
                          <button
                            onClick={() => {
                              setService('');
                              setSecret('');
                            }}
                          >
                            {t('Zrušiť', 'Cancel')}
                          </button>
                        </div>
                      </div>
                    )}
                  </section>
                );
              })}
              <div className="ut-line">
                <button
                  disabled={agents.length >= 6}
                  onClick={() => setAgents([...agents, { ...agents[0], role: roles[agents.length] }])}
                >
                  <Plus size={16} />
                  {t('Pridať agenta', 'Add agent')}
                </button>
                <button disabled={!ready} onClick={check}>
                  <Check size={16} />
                  {t('Overiť modely', 'Test models')} ({distinct.length})
                </button>
              </div>
              <p>
                {t(
                  'Overenie odošle jednu krátku otázku na každý rôzny model. API môže byť spoplatnené.',
                  'Testing sends one short request per distinct model. API charges may apply.',
                )}
              </p>
              {storageError && <em>{t('Zostavu sa nepodarilo uložiť.', 'Unable to save the team.')}</em>}
            </fieldset>
          )}
          <label htmlFor="ut-task">{t('Spoločná úloha', 'Shared task')}</label>
          <textarea
            id="ut-task"
            value={task}
            rows={4}
            maxLength={12000}
            disabled={!!busy}
            placeholder={t('Čo má tím vyriešiť?', 'What should the team solve?')}
            onChange={(e) => setTask(e.target.value)}
          />
          <label className="ut-line">
            <input
              type="checkbox"
              checked={review}
              disabled={!!busy}
              onChange={(e) => setReview(e.target.checked)}
            />
            {t('Agenti si navzájom skontrolujú návrhy', 'Agents review each other’s drafts')}
          </label>
          {!ready && !busy && providers.length > 0 && (
            <p className="ut-warn">
              {t(
                'Skontroluj roly, ID modelov a kľúče API v zostave tímu.',
                'Check roles, model IDs and API keys in the team settings.',
              )}
            </p>
          )}
          <p>
            {t(
              'Najviac ' +
                max +
                ' volaní API. Vybrané modely dostanú zadanie a tímové správy. Tím nemá prístup k ovládaniu PC.',
              'Up to ' +
                max +
                ' API calls. Selected models receive this task and the team messages. No PC control.',
            )}
          </p>
          <div className="ut-line">
            {!busy ? (
              <button className="ut-go" disabled={!ready || !task.trim()} onClick={run}>
                <Play size={16} />
                {t('Spustiť tím', 'Run team')}
              </button>
            ) : (
              <button onClick={() => controller.current?.abort()}>
                <Square size={15} />
                {t('Zastaviť', 'Stop')}
              </button>
            )}
            <span role="status">
              {busy === 'run' && last
                ? stages[last.stage] + ' ' + (waiting || []).map((n) => '#' + n).join(' ')
                : busy
                  ? t('Pracujem…', 'Working…')
                  : last?.stage === 'end' && !last.error
                    ? stages.end
                    : ''}
            </span>
          </div>
          {message && (
            <p className="ut-warn" role="alert">
              {message}
            </p>
          )}
          {last?.failed?.length ? (
            <p className="ut-warn">
              {t('Chyba pri niektorých krokoch', 'Some steps failed')} · {last.failed.join(', ')} ·{' '}
              {t('Prispelo', 'Contributors')} {last.contributors}/{roster.length}
            </p>
          ) : null}
          {final && (
            <div className="ut-answer" ref={output}>
              <h3>{stages.final}</h3>
              <div>{final}</div>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(final);
                    setCopied(true);
                  } catch {
                    setMessage(t('Označ a skopíruj text ručne.', 'Select and copy the answer manually.'));
                  }
                }}
              >
                <Copy size={15} />
                {copied ? t('Skopírované', 'Copied') : t('Kopírovať', 'Copy')}
              </button>
            </div>
          )}
          {board.length > 0 && <h3>{t('Správy medzi agentmi', 'Agent messages')}</h3>}
          {board.map(
            (ev, i) =>
              ev.agent && (
                <details key={i}>
                  <summary>
                    {stages[ev.stage]} · {label(ev.agent)} {ev.error ? '⚠ ' + error(ev.error) : '✓'}
                  </summary>
                  <div>{ev.text}</div>
                </details>
              ),
          )}
        </div>
      </div>
    </div>
  );
}
