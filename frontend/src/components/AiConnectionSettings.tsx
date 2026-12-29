import { useEffect, useState } from 'react';
import { tr } from '../lib/ui';
import { SecretInput } from './SecretInput';
import {
  getConnectionSettings,
  saveConnectionSettings,
  testConnectionKey,
  type ConnectionProvider,
  type ConnectionSettings,
} from '../lib/api';

/**
 * The graphical setup: provider, key (with a real Test), model, the Slovak
 * switch, Gmail and the Ollama fallback — saved by the server into the same
 * cloud-keys.env the console setup writes. Keys come back from the server
 * masked only; a typed key goes to the local server and, for Test, to the
 * chosen provider, nowhere else.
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

export function AiConnectionSettings() {
  const [state, setState] = useState<ConnectionSettings | null>(null);
  const [loadError, setLoadError] = useState('');
  const [provider, setProvider] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [model, setModel] = useState('');
  const [apiBase, setApiBase] = useState('');
  const [slovak, setSlovak] = useState(false);
  const [gmailAddress, setGmailAddress] = useState('');
  const [gmailPassword, setGmailPassword] = useState('');
  const [fallback, setFallback] = useState('');
  const [visionModel, setVisionModel] = useState('');
  const [testResult, setTestResult] = useState<{ ok: boolean | null; detail: string } | null>(null);
  const [testing, setTesting] = useState(false);
  const [saveMsg, setSaveMsg] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [showGmailPassword, setShowGmailPassword] = useState(false);

  const fill = (s: ConnectionSettings) => {
    setState(s);
    setProvider(s.provider);
    setKeyInput('');
    setModel(s.brain_model);
    setApiBase(s.api_base);
    setSlovak(s.slovak);
    setGmailAddress(s.gmail_address);
    setGmailPassword('');
    setFallback(s.ollama.fallback);
    setVisionModel(s.ollama.vision_model);
  };

  useEffect(() => {
    getConnectionSettings()
      .then(fill)
      .catch((e: any) => setLoadError(e?.message || tr('Failed to load')));
  }, []);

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

  const current: ConnectionProvider | undefined = state.providers.find(
    (p) => p.name === provider,
  );
  const isLightning = provider === 'nvidia' && model.toLowerCase().includes('lightning');

  const pickProvider = (name: string) => {
    setProvider(name);
    setTestResult(null);
    setSaveMsg('');
    const p = state.providers.find((x) => x.name === name);
    if (p) setModel(p.recommended_model);
  };

  const runTest = async () => {
    if (!provider) return;
    setTesting(true);
    setTestResult(null);
    try {
      const r = await testConnectionKey({
        provider,
        api_key: keyInput.trim() ? keyInput.trim() : undefined,
        model: model.trim() || undefined,
      });
      setTestResult(r);
    } catch (e: any) {
      setTestResult({ ok: null, detail: e?.message || 'Failed to test the key' });
    } finally {
      setTesting(false);
    }
  };

  const save = async () => {
    setSaveMsg('');
    try {
      const next = await saveConnectionSettings({
        provider,
        api_key: keyInput.trim() ? keyInput.trim() : null,
        brain_model: model.trim(),
        api_base: provider === 'custom' ? apiBase.trim() : undefined,
        slovak,
        gmail_address: gmailAddress.trim(),
        gmail_app_password: gmailPassword.trim() ? gmailPassword.trim() : null,
        ollama_fallback: fallback,
        ollama_vision_model: visionModel,
      });
      fill(next);
      setSaveMsg(tr('Saved — restart Ultron for the change to take effect'));
    } catch (e: any) {
      setSaveMsg(e?.message || tr('Failed to save'));
    }
  };

  return (
    <div>
      <Row label={tr('AI provider')} description={tr('Which AI Ultron thinks with')}>
        <select
          value={provider}
          onChange={(e) => pickProvider(e.target.value)}
          className={inputCls}
          style={inputStyle}
        >
          <option value="">{tr('Local only (Ollama)')}</option>
          {state.providers.map((p) => (
            <option key={p.name} value={p.name}>
              {PROVIDER_LABELS[p.name] || p.name}
            </option>
          ))}
        </select>
      </Row>

      {provider === 'custom' && (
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

      {provider && current && (
        <Row
          label={tr('API key')}
          description={
            current.key_set
              ? `${tr('Saved')}: ${current.key_masked}`
              : tr('Not set yet')
          }
        >
          <SecretInput
            value={keyInput}
            onChange={(v) => {
              setKeyInput(v);
              setTestResult(null);
            }}
            visible={showKey}
            onToggleVisible={() => setShowKey(!showKey)}
            placeholder={current.key_set ? tr('Type to replace it') : current.key_name}
            className={inputCls}
            style={inputStyle}
          />
          <button
            onClick={() => void runTest()}
            disabled={testing}
            className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer"
            style={{
              background: 'var(--color-bg-tertiary)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
            }}
          >
            {testing ? tr('Checking...') : tr('Test')}
          </button>
        </Row>
      )}

      {testResult && (
        <div
          className="text-xs py-1"
          style={{
            color:
              testResult.ok === true
                ? 'var(--color-success)'
                : testResult.ok === false
                  ? 'var(--color-error)'
                  : 'var(--color-text-tertiary)',
          }}
        >
          {tr(testResult.detail)}
        </div>
      )}

      {provider && (
        <Row label={tr('Model')} description={tr('Empty = the provider default')}>
          <input
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            placeholder={current?.recommended_model || ''}
            className={inputCls}
            style={inputStyle}
          />
        </Row>
      )}
      {isLightning && (
        <div className="text-xs py-1" style={{ color: 'var(--color-text-tertiary)' }}>
          {tr('Note: Lightning often answers with empty text. The Super VL model above works better.')}
        </div>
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

      <Row
        label={tr('Ollama fallback model')}
        description={
          state.ollama.reachable
            ? tr('Answers when the cloud cannot be reached')
            : tr('Ollama is not running')
        }
      >
        <select
          value={fallback}
          onChange={(e) => setFallback(e.target.value)}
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
      <Row label={tr('Screen reading model')} description={tr('The model that reads your screen')}>
        <select
          value={visionModel}
          onChange={(e) => setVisionModel(e.target.value)}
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
