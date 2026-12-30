import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react';
import { isSlovakUi, tr } from '../lib/ui';
import { SecretInput } from './SecretInput';
import { ModelPicker } from './ModelPicker';
import { formatProbeMs } from '../lib/cloudModels';
import {
  LOCAL_PROVIDER,
  MAX_BRAINS,
  addBrain,
  canAddBrain,
  chainPreset,
  moveBrain,
  removeBrain,
  setBrainEnabled,
  setBrainInstructions,
  setBrainModel,
  setBrainProvider,
  visionModels,
  type BrainSlot,
  type ChainPresetName,
} from '../lib/brains';
import {
  getConnectionModels,
  getConnectionSettings,
  reloadCloudEngine,
  saveConnectionSettings,
  testConnectionKey,
  type ConnectionModel,
  type ConnectionProvider,
  type ConnectionSettings,
  type ConnectionTestResult,
} from '../lib/api';

/**
 * The graphical setup: the brain chain (1–5 brains in priority order, each
 * a provider + model with its key and a real Test; a local Ollama model is
 * a brain like any other and can be switched off or removed), the vision
 * model pick, the Slovak switch, Gmail and the local screen-reading model
 * — saved by the server into the same cloud-keys.env the console setup
 * writes. Keys come back from the server masked only; a typed key goes to
 * the local server and, for Test, to the chosen provider, nowhere else.
 * Every save applies live: the running brain reads the chain from the
 * environment on each question.
 */

const PROVIDER_LABELS: Record<string, string> = {
  nvidia: 'NVIDIA Nemotron (free)',
  openrouter: 'OpenRouter (free)',
  gemini: 'Google Gemini (free)',
  glm: 'Z.ai GLM',
  openai: 'OpenAI (paid)',
  claude: 'Anthropic Claude (paid)',
  deepseek: 'DeepSeek (paid)',
  custom: 'Another OpenAI-compatible service',
};

const inputCls = 'text-sm px-3 py-1.5 rounded-lg outline-none w-56';
const inputStyle = {
  background: 'var(--color-bg-secondary)',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
} as const;
const btnStyle = {
  background: 'var(--color-bg-tertiary)',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
} as const;

function Row({
  label,
  description,
  children,
}: {
  label: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className="flex items-center justify-between py-3 gap-4"
      style={{ borderBottom: '1px solid var(--color-border-subtle)' }}
    >
      <div className="min-w-0">
        <div className="text-sm" style={{ color: 'var(--color-text)' }}>
          {label}
        </div>
        {description && (
          <div
            className="text-xs mt-0.5 break-words"
            style={{ color: 'var(--color-text-tertiary)' }}
          >
            {description}
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 shrink-0">{children}</div>
    </div>
  );
}

function TestResultLine({ result }: { result: ConnectionTestResult }) {
  return (
    <div
      className="text-xs py-1"
      style={{
        color:
          result.ok === true
            ? 'var(--color-success)'
            : result.ok === false
              ? 'var(--color-error)'
              : 'var(--color-text-tertiary)',
      }}
    >
      {tr(result.detail)}
      {result.model && <> · {result.model}</>}
      {result.ms > 0 && <> · {formatProbeMs(result.ms, isSlovakUi())}</>}
    </div>
  );
}

type Catalog = { source: 'live' | 'known' | 'none'; models: ConnectionModel[] };

/** The Pilot switches as the settings state carries them; a missing
 * `pilot` field (older server) means both off. */
export function pilotFromSettings(s: {
  pilot?: { confirm: boolean; muted: boolean };
}): { confirm: boolean; muted: boolean } {
  return { confirm: s.pilot?.confirm ?? false, muted: s.pilot?.muted ?? false };
}

/** The Pilot switches as the save payload names them. */
export function pilotSaveFields(confirm: boolean, muted: boolean) {
  return { pilot_confirm: confirm, pilot_muted: muted };
}

/** The same switch the Slovak row uses. */
function Switch({
  on,
  onToggle,
  label,
}: {
  on: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      onClick={onToggle}
      className="relative w-11 h-6 rounded-full transition-colors cursor-pointer"
      style={{ background: on ? 'var(--color-accent)' : 'var(--color-bg-tertiary)' }}
      aria-pressed={on}
      aria-label={label}
    >
      <span
        className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white"
        style={{
          transform: on ? 'translateX(20px)' : 'translateX(0)',
          boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
        }}
      />
    </button>
  );
}

export function AiConnectionSettings({ onSlovakChange }: { onSlovakChange?: (enabled: boolean) => void } = {}) {
  const [state, setState] = useState<ConnectionSettings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [brains, setBrains] = useState<BrainSlot[]>([]);
  const [keyInputs, setKeyInputs] = useState<Record<string, string>>({});
  const [keyVisible, setKeyVisible] = useState<Record<string, boolean>>({});
  const [apiBase, setApiBase] = useState('');
  const [visionProvider, setVisionProvider] = useState('');
  const [visionModelPick, setVisionModelPick] = useState('');
  const [slovak, setSlovak] = useState(false);
  const [pilotConfirm, setPilotConfirm] = useState(false);
  const [pilotMuted, setPilotMuted] = useState(false);
  const [gmailAddress, setGmailAddress] = useState('');
  const [gmailPassword, setGmailPassword] = useState('');
  const [showGmailPassword, setShowGmailPassword] = useState(false);
  const [localVisionModel, setLocalVisionModel] = useState('');
  const [catalogs, setCatalogs] = useState<Record<string, Catalog>>({});
  const [testResults, setTestResults] = useState<
    Record<string, ConnectionTestResult | null>
  >({});
  const [testingKey, setTestingKey] = useState('');
  const [saveMsg, setSaveMsg] = useState('');

  const fill = (s: ConnectionSettings) => {
    setState(s);
    setBrains(
      (s.brains ?? []).map((b) => ({
        provider: b.provider,
        model: b.model,
        enabled: b.enabled,
        instructions: b.instructions ?? '',
      })),
    );
    setKeyInputs({});
    setTestResults({});
    setApiBase(s.api_base);
    setVisionProvider(s.vision?.provider ?? '');
    setVisionModelPick(s.vision?.model ?? '');
    setSlovak(s.slovak);
    const pilot = pilotFromSettings(s);
    setPilotConfirm(pilot.confirm);
    setPilotMuted(pilot.muted);
    setGmailAddress(s.gmail_address);
    setGmailPassword('');
    setLocalVisionModel(s.ollama.vision_model);
  };

  useEffect(() => {
    getConnectionSettings()
      .then(fill)
      .catch((e: any) => setLoadError(e?.message || tr('Failed to load')));
  }, []);

  // The model catalogs for every provider the chain or the vision pick
  // names. A failure simply leaves that picker on its text-field fallback
  // — never an error state.
  useEffect(() => {
    let cancelled = false;
    const wanted = Array.from(
      new Set([...brains.map((b) => b.provider), visionProvider]),
    ).filter((p) => p && p !== LOCAL_PROVIDER && catalogs[p] === undefined);
    for (const p of wanted) {
      getConnectionModels(p)
        .then((c) => {
          if (!cancelled) {
            setCatalogs((prev) => ({
              ...prev,
              [p]: { source: c.source, models: c.models },
            }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCatalogs((prev) => ({
              ...prev,
              [p]: { source: 'none', models: [] },
            }));
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [brains, visionProvider, catalogs]);

  if (loadError) {
    return (
      <div className="text-xs py-2" style={{ color: 'var(--color-error)' }}>
        {tr('Could not load the connection settings')}: {loadError}
      </div>
    );
  }
  if (!state) {
    return (
      <div className="text-xs py-2" style={{ color: 'var(--color-text-tertiary)' }}>
        {tr('Checking...')}
      </div>
    );
  }

  const providerInfo = (name: string): ConnectionProvider | undefined =>
    state.providers.find((p) => p.name === name);

  const defaultModelFor = (name: string): string => {
    if (name === LOCAL_PROVIDER) {
      return state.ollama.fallback || state.ollama.models[0]?.name || '';
    }
    if (!name) return '';
    return providerInfo(name)?.recommended_model ?? '';
  };

  const pickSlotProvider = (i: number, name: string) => {
    setBrains((prev) => setBrainProvider(prev, i, name, defaultModelFor(name)));
    setSaveMsg('');
  };

  const runTest = async (
    key: string,
    test: Parameters<typeof testConnectionKey>[0],
  ) => {
    setTestingKey(key);
    setTestResults((prev) => ({ ...prev, [key]: null }));
    try {
      const r = await testConnectionKey(test);
      setTestResults((prev) => ({ ...prev, [key]: r }));
    } catch (e: any) {
      setTestResults((prev) => ({
        ...prev,
        [key]: {
          ok: null,
          detail: e?.message || 'Failed to test the key',
          model: '',
          ms: 0,
        },
      }));
    } finally {
      setTestingKey('');
    }
  };

  const runSlotTest = (i: number) => {
    const slot = brains[i];
    if (slot.provider === LOCAL_PROVIDER) {
      void runTest(`slot-${i}`, {
        provider: LOCAL_PROVIDER,
        model: slot.model || undefined,
      });
    } else if (slot.provider) {
      void runTest(`slot-${i}`, {
        provider: slot.provider,
        api_key: keyInputs[slot.provider]?.trim() || undefined,
        model: slot.model.trim() || undefined,
      });
    }
  };

  const runVisionTest = () => {
    if (!visionProvider) return;
    void runTest('vision', {
      provider: visionProvider,
      api_key: keyInputs[visionProvider]?.trim() || undefined,
      model: visionModelPick.trim() || undefined,
      vision: true,
    });
  };

  const save = async () => {
    setSaveMsg('');
    try {
      // Keys are filed per provider (the store is per provider, shared by
      // every slot that names it) before the chain itself is saved.
      for (const [name, key] of Object.entries(keyInputs)) {
        if (key.trim()) {
          await saveConnectionSettings({
            api_key_provider: name,
            api_key: key.trim(),
          });
        }
      }
      const next = await saveConnectionSettings({
        brains: brains.map((b) => ({
          provider: b.provider,
          model: b.model.trim(),
          enabled: b.enabled,
          instructions: b.instructions ?? '',
        })),
        vision_provider: visionProvider,
        vision_model: visionModelPick.trim(),
        api_base: brains.some((b) => b.provider === 'custom')
          ? apiBase.trim()
          : undefined,
        slovak,
        ...pilotSaveFields(pilotConfirm, pilotMuted),
        gmail_address: gmailAddress.trim(),
        gmail_app_password: gmailPassword.trim() ? gmailPassword.trim() : null,
        ollama_vision_model: localVisionModel,
      });
      if (next.slovak !== state?.slovak) onSlovakChange?.(next.slovak);
      fill(next);
      // The brain reads the chain from the environment on every request,
      // so the save is already live there; the reload only rebuilds the
      // command palette's cloud engine. Best-effort: its failure must not
      // fail a save that already took effect.
      await reloadCloudEngine();
      setSaveMsg(
        next.restart_needed_for?.includes('voice')
          ? tr(
              'Saved — applies right away; Slovak listening and the voice need the Ultron window restarted',
            )
          : tr('Saved — applies right away'),
      );
    } catch (e: any) {
      setSaveMsg(e?.message || tr('Failed to save'));
    }
  };

  const testButton = (key: string, onClick: () => void) => (
    <button
      onClick={onClick}
      disabled={testingKey === key}
      className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer"
      style={btnStyle}
    >
      {testingKey === key ? tr('Checking...') : tr('Test')}
    </button>
  );

  return (
    <div>
      <div
        className="text-xs pt-1 pb-2"
        style={{ color: 'var(--color-text-tertiary)' }}
      >
        {tr(
          'Ultron asks the switched-on brains in order; when one fails, the next one answers. A local Ollama model is a brain like any other — it can be switched off or removed.',
        )}
      </div>

      <div className="flex items-center gap-2 pb-2 flex-wrap">
        <span
          className="text-xs"
          style={{ color: 'var(--color-text-tertiary)' }}
        >
          {tr('Chain presets:')}
        </span>
        {(
          [
            ['cloudLocal', 'Cloud + local backup'],
            ['cloudOnly', 'Cloud only'],
            ['localOnly', 'Local only'],
          ] as Array<[ChainPresetName, string]>
        ).map(([name, label]) => (
          <button
            key={name}
            onClick={() => {
              // A preset only fills the form; Save writes it, like
              // every other edit on this page.
              setBrains(chainPreset(name));
              setSaveMsg('');
            }}
            className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer"
            style={btnStyle}
          >
            {tr(label)}
          </button>
        ))}
      </div>

      {brains.map((slot, i) => {
        const info =
          slot.provider && slot.provider !== LOCAL_PROVIDER
            ? providerInfo(slot.provider)
            : undefined;
        const catalog = slot.provider ? catalogs[slot.provider] : undefined;
        const isLightning =
          slot.provider === 'nvidia' &&
          slot.model.toLowerCase().includes('lightning');
        return (
          <div
            key={i}
            className="py-2"
            style={{ borderBottom: '1px solid var(--color-border-subtle)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-sm font-medium"
                style={{ color: 'var(--color-text)' }}
              >
                {tr('Brain')} {i + 1}
              </span>
              <span className="flex items-center gap-1">
                <button
                  onClick={() => setBrains((prev) => moveBrain(prev, i, -1))}
                  disabled={i === 0}
                  className="p-1.5 rounded-lg outline-none cursor-pointer disabled:opacity-40"
                  style={btnStyle}
                  aria-label={tr('Move up')}
                  title={tr('Move up')}
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  onClick={() => setBrains((prev) => moveBrain(prev, i, 1))}
                  disabled={i === brains.length - 1}
                  className="p-1.5 rounded-lg outline-none cursor-pointer disabled:opacity-40"
                  style={btnStyle}
                  aria-label={tr('Move down')}
                  title={tr('Move down')}
                >
                  <ChevronDown size={14} />
                </button>
                <button
                  onClick={() => setBrains((prev) => removeBrain(prev, i))}
                  className="p-1.5 rounded-lg outline-none cursor-pointer"
                  style={btnStyle}
                  aria-label={tr('Remove brain')}
                  title={tr('Remove brain')}
                >
                  <Trash2 size={14} />
                </button>
                <button
                  onClick={() =>
                    setBrains((prev) => setBrainEnabled(prev, i, !slot.enabled))
                  }
                  className="relative w-11 h-6 rounded-full transition-colors cursor-pointer ml-1"
                  style={{
                    background: slot.enabled
                      ? 'var(--color-accent)'
                      : 'var(--color-bg-tertiary)',
                  }}
                  aria-pressed={slot.enabled}
                  aria-label={tr('Brain on/off')}
                >
                  <span
                    className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white"
                    style={{
                      transform: slot.enabled
                        ? 'translateX(20px)'
                        : 'translateX(0)',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                    }}
                  />
                </button>
              </span>
            </div>

            <Row
              label={tr('AI provider')}
              description={tr('Which AI this brain thinks with')}
            >
              <select
                value={slot.provider}
                onChange={(e) => pickSlotProvider(i, e.target.value)}
                className={inputCls}
                style={inputStyle}
                aria-label={`${tr('AI provider')} ${i + 1}`}
              >
                <option value="">OmniRoute</option>
                {state.providers.map((p) => (
                  <option key={p.name} value={p.name}>
                    {PROVIDER_LABELS[p.name] || p.name}
                  </option>
                ))}
                <option value={LOCAL_PROVIDER}>{tr('Local — Ollama')}</option>
              </select>
            </Row>

            {slot.provider === 'custom' && (
              <Row label={tr('Service URL')} description={tr('Ending in /v1')}>
                <input
                  type="text"
                  value={apiBase}
                  onChange={(e) => setApiBase(e.target.value)}
                  placeholder="https://api.groq.com/openai/v1"
                  className={inputCls}
                  style={inputStyle}
                />
              </Row>
            )}

            {info && (
              <Row
                label={tr('API key')}
                description={
                  info.key_set
                    ? `${tr('Saved')}: ${info.key_masked}`
                    : tr('Not set yet')
                }
              >
                <SecretInput
                  value={keyInputs[slot.provider] ?? ''}
                  onChange={(v) => {
                    setKeyInputs((prev) => ({ ...prev, [slot.provider]: v }));
                    setTestResults((prev) => ({ ...prev, [`slot-${i}`]: null }));
                  }}
                  visible={!!keyVisible[slot.provider]}
                  onToggleVisible={() =>
                    setKeyVisible((prev) => ({
                      ...prev,
                      [slot.provider]: !prev[slot.provider],
                    }))
                  }
                  placeholder={
                    info.key_set ? tr('Type to replace it') : info.key_name
                  }
                  className={inputCls}
                  style={inputStyle}
                />
              </Row>
            )}

            <Row
              label={tr('Model')}
              description={
                slot.provider === LOCAL_PROVIDER
                  ? state.ollama.reachable
                    ? tr('A model on this PC')
                    : tr('Ollama is not running')
                  : tr('Empty = the provider default')
              }
            >
              {slot.provider === LOCAL_PROVIDER ? (
                <select
                  value={slot.model}
                  onChange={(e) =>
                    setBrains((prev) => setBrainModel(prev, i, e.target.value))
                  }
                  className={inputCls}
                  style={inputStyle}
                  disabled={!state.ollama.reachable}
                  aria-label={`${tr('Model')} ${i + 1}`}
                >
                  <option value="">{tr('Default')}</option>
                  {state.ollama.models.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name} ({m.size_gb} GB)
                    </option>
                  ))}
                </select>
              ) : slot.provider ? (
                <ModelPicker
                  models={catalog?.models ?? null}
                  source={catalog?.source ?? 'none'}
                  value={slot.model}
                  onChange={(v) => {
                    setBrains((prev) => setBrainModel(prev, i, v));
                    setTestResults((prev) => ({ ...prev, [`slot-${i}`]: null }));
                  }}
                  placeholder={info?.recommended_model || ''}
                />
              ) : (
                <input
                  type="text"
                  value={slot.model}
                  onChange={(e) =>
                    setBrains((prev) => setBrainModel(prev, i, e.target.value))
                  }
                  placeholder={tr('Default')}
                  className={inputCls}
                  style={inputStyle}
                  aria-label={`${tr('Model')} ${i + 1}`}
                />
              )}
              {(slot.provider === LOCAL_PROVIDER || slot.provider) &&
                testButton(`slot-${i}`, () => runSlotTest(i))}
            </Row>
            {testResults[`slot-${i}`] && (
              <TestResultLine result={testResults[`slot-${i}`]!} />
            )}

            <Row
              label={tr('Own instructions')}
              description={tr(
                'Your own words for this brain only — it is asked with them first, e.g. answer with information, not links. Empty = no extra instructions.',
              )}
            >
              <textarea
                value={slot.instructions ?? ''}
                onChange={(e) =>
                  setBrains((prev) => setBrainInstructions(prev, i, e.target.value))
                }
                rows={3}
                placeholder={tr('Optional')}
                className={inputCls}
                style={inputStyle}
                aria-label={`${tr('Own instructions')} ${i + 1}`}
              />
            </Row>
            {isLightning && (
              <div
                className="text-xs py-1"
                style={{ color: 'var(--color-text-tertiary)' }}
              >
                {tr('Note: Lightning often answers with empty text. The Super VL model above works better.')}
              </div>
            )}
          </div>
        );
      })}

      <div className="py-3">
        <button
          onClick={() =>
            setBrains((prev) =>
              addBrain(
                prev,
                state.providers[0]?.name ?? '',
                defaultModelFor(state.providers[0]?.name ?? ''),
              ),
            )
          }
          disabled={!canAddBrain(brains)}
          className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer disabled:opacity-40 flex items-center gap-1.5"
          style={btnStyle}
        >
          <Plus size={14} />
          {tr('Add a brain')}
          {brains.length >= MAX_BRAINS && <> ({tr('max')} {MAX_BRAINS})</>}
        </button>
      </div>

      <Row
        label={tr('Vision model')}
        description={tr(
          'The model Pilot and screen reading see with. Only models that take images are offered; the key is the provider\u2019s own, set with its brain above.',
        )}
      >
        <select
          value={visionProvider}
          onChange={(e) => {
            const name = e.target.value;
            setVisionProvider(name);
            setVisionModelPick(name ? defaultModelFor(name) : '');
            setTestResults((prev) => ({ ...prev, vision: null }));
          }}
          className={inputCls}
          style={inputStyle}
          aria-label={tr('Vision model')}
        >
          <option value="">{tr('Not set (built-in list, then local)')}</option>
          {state.providers.map((p) => (
            <option key={p.name} value={p.name}>
              {PROVIDER_LABELS[p.name] || p.name}
            </option>
          ))}
        </select>
        {visionProvider && (
          <>
            <ModelPicker
              models={
                catalogs[visionProvider]
                  ? visionModels(catalogs[visionProvider].models)
                  : null
              }
              source={catalogs[visionProvider]?.source ?? 'none'}
              value={visionModelPick}
              onChange={(v) => {
                setVisionModelPick(v);
                setTestResults((prev) => ({ ...prev, vision: null }));
              }}
              placeholder={providerInfo(visionProvider)?.recommended_model || ''}
            />
            {testButton('vision', runVisionTest)}
          </>
        )}
      </Row>
      {testResults['vision'] && (
        <TestResultLine result={testResults['vision']!} />
      )}

      <Row
        label={tr('Slovenčina')}
        description={tr('Slovak listening, replies and voice in one click')}
      >
        <button
          onClick={() => setSlovak(!slovak)}
          className="relative w-11 h-6 rounded-full transition-colors cursor-pointer"
          style={{ background: slovak ? 'var(--color-accent)' : 'var(--color-bg-tertiary)' }}
          aria-pressed={slovak}
        >
          <span
            className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white"
            style={{
              transform: slovak ? 'translateX(20px)' : 'translateX(0)',
              boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
            }}
          />
        </button>
      </Row>

      <div
        className="text-sm font-medium pt-4 pb-1"
        style={{ color: 'var(--color-text)' }}
      >
        {tr('Pilot')}
      </div>

      <Row
        label={tr('Confirm before acting')}
        description={tr(
          'Pilot asks first before a step that sends, deletes or buys something',
        )}
      >
        <Switch
          on={pilotConfirm}
          onToggle={() => setPilotConfirm(!pilotConfirm)}
          label={tr('Confirm before acting')}
        />
      </Row>

      <Row
        label={tr('Mute Pilot announcements')}
        description={tr(
          'Pilot does not say its steps aloud while it works; the texts on screen stay',
        )}
      >
        <Switch
          on={pilotMuted}
          onToggle={() => setPilotMuted(!pilotMuted)}
          label={tr('Mute Pilot announcements')}
        />
      </Row>

      <Row label={tr('Gmail address')} description={tr('To read mail and draft replies')}>
        <input
          type="text"
          value={gmailAddress}
          onChange={(e) => setGmailAddress(e.target.value)}
          placeholder="meno@gmail.com"
          className={inputCls}
          style={inputStyle}
        />
      </Row>
      <Row
        label={tr('Gmail app password')}
        description={
          (state.gmail_password_set
            ? `${tr('Saved')}. `
            : '') + tr('An app password from Google, not your real password')
        }
      >
        <SecretInput
          value={gmailPassword}
          onChange={setGmailPassword}
          visible={showGmailPassword}
          onToggleVisible={() => setShowGmailPassword(!showGmailPassword)}
          placeholder={state.gmail_password_set ? tr('Type to replace it') : 'xxxx xxxx xxxx xxxx'}
          className={inputCls}
          style={inputStyle}
        />
      </Row>

      <Row label={tr('Screen reading model')} description={tr('The local model that reads your screen when no vision model is set')}>
        <select
          value={localVisionModel}
          onChange={(e) => setLocalVisionModel(e.target.value)}
          className={inputCls}
          style={inputStyle}
          disabled={!state.ollama.reachable}
        >
          <option value="">{tr('Default')}</option>
          {state.ollama.models.map((m) => (
            <option key={m.name} value={m.name}>
              {m.name} ({m.size_gb} GB)
            </option>
          ))}
        </select>
      </Row>

      <div className="flex items-center gap-3 pt-3">
        <button
          onClick={() => void save()}
          className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer"
          style={{
            background: 'var(--color-accent, var(--color-bg-tertiary))',
            color: '#09090b',
            border: '1px solid var(--color-border)',
          }}
        >
          {tr('Save')}
        </button>
        {saveMsg && (
          <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            {saveMsg}
          </span>
        )}
      </div>
    </div>
  );
}
