import { Team } from '../components/Team';
import { savedUiLanguage, syncDesktop } from '../lib/uiLanguage';
import { useState, useEffect, useCallback, useMemo, useRef, useId } from 'react';
import { setUiLang, tr } from '../lib/ui';
import {
  Palette,
  Globe,
  Cpu,
  Database,
  Info,
  Check,
  Sun,
  Moon,
  Monitor,
  Download,
  Upload,
  Trash2,
  Mic,
  Key,
  Search,
  Brain,
  RefreshCw,
} from 'lucide-react';
import { useAppStore, type ThemeMode } from '../lib/store';
import { authHeaders } from '../lib/api';
import { deviceTimeZone, listTimeZones, resolveTimeZone, utcOffsetLabel } from '../lib/timezone';
import {
  checkHealth,
  fetchSpeechHealth,
  fetchTtsHealth,
  getMemoryStats,
  getInferenceSource,
  setInferenceSource,
  getConnectionSettings,
  saveConnectionSettings,
  getCloudKeyStatus,
  saveCloudKey,
  fetchToolCredentialStatus,
  saveToolCredentials,
  deleteToolCredential,
  isTauri,
  type InferenceSource,
  type MemoryStats,
} from '../lib/api';
import { isAutoUpdateDisabled, setAutoUpdateDisabled } from '../components/Desktop/UpdateChecker';
import { AiConnectionSettings } from '../components/AiConnectionSettings';
import { ATLAS_ENV_KEY, CONNECTION_BY_ENV_KEY } from '../lib/cloudModels';

/** The one key store for provider API keys (PC 1.4.0, plan point E):
 * the server's connection settings (cloud-keys.env) — the same store
 * the Cloud Models panel and the "AI and connection" section read and
 * write. The connection provider a Settings key row belongs to, derived
 * from its env key name; Atlas Cloud is the key-only extra entry there.
 * Returns null for keys that are not provider keys (tool keys). */
export function connectionProviderForKey(keyName: string): string | null {
  if (keyName === ATLAS_ENV_KEY) return 'atlascloud';
  return CONNECTION_BY_ENV_KEY[keyName] ?? null;
}

/** Read a provider key's state (set + masked) from the connection
 * settings — never from Tauri secure storage. */
export async function connectionKeyEntry(keyName: string) {
  const provider = connectionProviderForKey(keyName);
  if (!provider) return undefined;
  const state = await getConnectionSettings();
  return provider === 'atlascloud'
    ? state.extra_keys.find((k) => k.name === 'atlascloud')
    : state.providers.find((p) => p.name === provider);
}

/** Save (or, with an empty value, remove) a provider key through the
 * connection settings, so every part of the app sees the same key. */
export async function saveConnectionKey(keyName: string, value: string) {
  const provider = connectionProviderForKey(keyName);
  if (!provider) throw new Error('Not a connection provider key');
  if (provider === 'atlascloud') {
    await saveConnectionSettings({ atlascloud_api_key: value });
  } else {
    await saveConnectionSettings({ api_key_provider: provider, api_key: value });
  }
}

const CLOUD_KEY_STATUS_CHANGED = 'openjarvis-cloud-key-status-changed';

function OllamaModelList() {
  const [models, setModels] = useState<Array<{ name: string; size: number }>>([]);
  useEffect(() => {
    fetch('http://localhost:11434/api/tags')
      .then(r => r.json())
      .then(data => setModels((data.models || []).map((m: any) => ({ name: m.name, size: m.size }))))
      .catch(() => setModels([]));
  }, []);
  if (models.length === 0) return <span className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>{tr("No models loaded")}</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {models.map(m => (
        <span key={m.name} className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px]"
          style={{ background: 'var(--color-bg-tertiary)', color: 'var(--color-text)' }}>
          <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--color-success)', display: 'inline-block' }} />
          {m.name} ({(m.size / 1e9).toFixed(1)} {tr("GB)")}
        </span>
      ))}
    </div>
  );
}

function ApiKeyInput({
  keyName,
  placeholder,
  toolName,
}: {
  keyName: string;
  placeholder: string;
  toolName?: string;
}) {
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const [keyMasked, setKeyMasked] = useState('');
  const [error, setError] = useState('');
  // Provider keys live in the connection settings (cloud-keys.env) —
  // the same store as everywhere else, in the desktop app too; Tauri
  // secure storage is no longer a second key store. Only tool keys
  // (toolName) keep the tool-credential path below.
  const connectionProvider = connectionProviderForKey(keyName);
  const desktopKeyStorage = isTauri() && !connectionProvider;
  const serverToolStorage = !desktopKeyStorage && !connectionProvider && !!toolName;
  const canManage = !!connectionProvider || desktopKeyStorage || serverToolStorage;

  const refresh = useCallback(async () => {
    if (!canManage) {
      setHasKey(false);
      return;
    }
    try {
      if (connectionProvider) {
        const entry = await connectionKeyEntry(keyName);
        setHasKey(!!entry?.key_set);
        setKeyMasked(entry?.key_masked ?? '');
      } else if (desktopKeyStorage) {
        // Tool keys only — provider keys never reach this branch.
        const status = await getCloudKeyStatus();
        setHasKey(!!status[keyName]);
      } else {
        const status = await fetchToolCredentialStatus(toolName!);
        setHasKey(!!status[keyName]);
      }
    } catch {
      setHasKey(false);
    }
  }, [canManage, connectionProvider, desktopKeyStorage, keyName, toolName]);

  useEffect(() => {
    void refresh();
    window.addEventListener(CLOUD_KEY_STATUS_CHANGED, refresh);
    return () => window.removeEventListener(CLOUD_KEY_STATUS_CHANGED, refresh);
  }, [refresh]);

  const save = async (v: string) => {
    const next = v.trim();
    if (!next) return;
    setError('');
    try {
      if (connectionProvider) {
        await saveConnectionKey(keyName, next);
      } else if (desktopKeyStorage) {
        await saveCloudKey(keyName, next);
      } else if (toolName) {
        await saveToolCredentials(toolName, { [keyName]: next });
      } else {
        return;
      }
      setValue('');
      setHasKey(true);
      setSaved(true);
      window.dispatchEvent(new Event(CLOUD_KEY_STATUS_CHANGED));
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      setError(e?.message || 'Failed to save API key');
    }
  };

  const remove = async () => {
    setError('');
    try {
      if (connectionProvider) {
        await saveConnectionKey(keyName, '');
      } else if (desktopKeyStorage) {
        await saveCloudKey(keyName, '');
      } else if (toolName) {
        await deleteToolCredential(toolName, keyName);
      } else {
        return;
      }
      setValue('');
      setHasKey(false);
      setKeyMasked('');
      setSaved(true);
      window.dispatchEvent(new Event(CLOUD_KEY_STATUS_CHANGED));
      setTimeout(() => setSaved(false), 2000);
    } catch (e: any) {
      setError(e?.message || 'Failed to remove API key');
    }
  };

  return (
    <div className="flex items-center gap-2">
      <input
        type="password"
        value={value}
        onChange={e => setValue(e.target.value)}
        onBlur={() => { if (value.trim()) void save(value); }}
        placeholder={hasKey ? (connectionProvider ? `${tr("Saved")}: ${keyMasked}` : desktopKeyStorage ? tr("Saved in secure storage") : tr("Saved by local server")) : placeholder}
        disabled={!canManage}
        className="w-48 px-2 py-1 rounded text-xs"
        style={{ background: 'var(--color-bg)', border: '1px solid var(--color-border)', color: 'var(--color-text)' }} />
      {hasKey && (
        <button
          onClick={() => void remove()}
          className="px-2 py-1 rounded text-[10px] cursor-pointer"
          style={{ color: 'var(--color-error)', border: '1px solid var(--color-error)' }}
        >
          {tr("Remove")}
        </button>
      )}
      {saved && <span className="text-[10px]" style={{ color: 'var(--color-success)' }}>{tr("Saved")}</span>}
      {error && <span className="text-[10px]" style={{ color: 'var(--color-error)' }}>{error}</span>}
    </div>
  );
}

function CloudProviderStatus({ label, keyName }: { label: string; keyName: string }) {
  const [hasKey, setHasKey] = useState(false);

  const refresh = useCallback(async () => {
    // The same one store as the key inputs below: the connection
    // settings (cloud-keys.env), not Tauri secure storage.
    try {
      const entry = await connectionKeyEntry(keyName);
      setHasKey(!!entry?.key_set);
    } catch {
      setHasKey(false);
    }
  }, [keyName]);

  useEffect(() => {
    void refresh();
    window.addEventListener(CLOUD_KEY_STATUS_CHANGED, refresh);
    return () => window.removeEventListener(CLOUD_KEY_STATUS_CHANGED, refresh);
  }, [refresh]);

  return (
    <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
      <span style={{
        width: 6, height: 6, borderRadius: '50%', display: 'inline-block',
        background: hasKey ? 'var(--color-success)' : 'var(--color-text-tertiary)',
      }} />
      {label}
    </span>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      className="rounded-xl p-5"
      style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)' }}
    >
      <h3 className="text-sm font-semibold mb-4" style={{ color: 'var(--color-text)' }}>
        {title}
      </h3>
      {children}
    </div>
  );
}

function SettingRow({ label, description, children }: { label: string; description?: string; children: React.ReactNode }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  // Name the row's control after the row: a lone field or switch gets the label as its
  // name and the description as its hint; several buttons become a named group.
  useEffect(() => {
    const el = box.current;
    if (!el || !label) return;
    const controls = el.querySelectorAll<HTMLElement>('input, select, textarea, button');
    const target = controls.length === 1 ? controls[0] : el;
    if (controls.length !== 1) el.setAttribute('role', 'group');
    if (!target.hasAttribute('aria-label')) target.setAttribute('aria-labelledby', `${id}-l`);
    if (description) target.setAttribute('aria-describedby', `${id}-d`);
  });
  return (
    <div className="flex items-center justify-between py-3" style={{ borderBottom: '1px solid var(--color-border-subtle)' }}>
      <div className="min-w-0">
        <div id={`${id}-l`} className="text-sm" style={{ color: 'var(--color-text)' }}>{label}</div>
        {description && (
          <div id={`${id}-d`} className="text-xs mt-0.5 break-words" style={{ color: 'var(--color-text-tertiary)' }}>{description}</div>
        )}
      </div>
      <div ref={box}>{children}</div>
    </div>
  );
}

type MemoryStatus =
  | { kind: 'loading' }
  | { kind: 'ready'; stats: MemoryStats }
  | { kind: 'error'; message: string };

export function MemoryStatusRow({
  status,
  onRetry,
}: {
  status: MemoryStatus;
  onRetry: () => void;
}) {
  const stats = status.kind === 'ready' ? status.stats : null;
  const description = status.kind === 'error'
    ? status.message
    : status.kind === 'loading'
      ? tr("Checking memory backend...")
      : stats?.backend === 'none'
        ? tr("Memory is not configured")
        : `${stats?.backend} backend — ${stats?.entries} entries`;
  const label = status.kind === 'loading'
    ? tr("Checking...")
    : stats?.backend === 'none'
      ? tr("Not configured")
      : stats
        ? `${stats.entries} entries`
        : tr("Unavailable");

  return (
    <SettingRow label={tr("Memory status")} description={description}>
      <div className="flex items-center gap-2">
        <Brain size={14} style={{ color: stats && stats.backend !== 'none' ? 'var(--color-accent)' : 'var(--color-text-tertiary)' }} />
        <span className="text-xs whitespace-nowrap" style={{ color: 'var(--color-text-secondary)' }}>
          {label}
        </span>
        {status.kind === 'error' && (
          <button
            type="button"
            onClick={onRetry}
            className="text-xs underline cursor-pointer whitespace-nowrap"
            style={{ color: 'var(--color-accent)' }}
          >
            {tr("Retry")}
          </button>
        )}
      </div>
    </SettingRow>
  );
}

const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: tr("Light"), icon: Sun },
  { value: 'dark', label: tr("Dark"), icon: Moon },
  { value: 'system', label: tr("System"), icon: Monitor },
];

export function SettingsPage() {
  const [localTeam]=useState(()=>{try{return JSON.parse(localStorage.getItem('ultron.settings')||'{}').model==='qwen3.5:2b';}catch{return true;}});
  const [language,setLanguage]=useState(savedUiLanguage);
  const [team,setTeam]=useState(false);
  const [langError,setLangError]=useState(false);
  const chooseLanguage=async(lang:string)=>{
    try{
      const data=JSON.parse(localStorage.getItem('ultron.settings')||'{}');
      localStorage.setItem('ultron.settings',JSON.stringify({...data,lang}));
      setUiLang(lang);setLanguage(lang);
      if(lang==='sk-SK'||language==='sk-SK')await syncDesktop(lang==='sk-SK'?data.skVoice||'lukas':'');
      setLangError(false);
    }catch{setLangError(true);}
  };

  const settings = useAppStore((s) => s.settings);
  const timeZones = useMemo(listTimeZones, []);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const [avatar, setAvatar] = useState('orb');
  useEffect(() => {
    fetch('/v1/ultron/presence', { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d?.look && setAvatar(d.look))
      .catch(() => {});
  }, []);
  const switchAvatar = (look: string) => {
    setAvatar(look);
    fetch(`/v1/ultron/sentinel?on=${look === 'humanoid'}`, { method: tr("POST"), headers: authHeaders() }).catch(() => {});
    showSaved();
  };
  const conversations = useAppStore((s) => s.conversations);
  const serverInfo = useAppStore((s) => s.serverInfo);
  const [healthy, setHealthy] = useState<boolean | null>(null);
  const [speechBackendAvailable, setSpeechBackendAvailable] = useState<boolean | null>(null);
  const [ttsBackend, setTtsBackend] = useState<{ available: boolean; backend?: string; voice_id?: string } | null>(null);
  const [saved, setSaved] = useState(false);

  const [autoUpdateEnabled, setAutoUpdateEnabled] = useState(() => !isAutoUpdateDisabled());
  const [updateCheckState, setUpdateCheckState] = useState<'idle' | 'checking' | 'available' | 'latest'>('idle');

  const handleAutoUpdateToggle = useCallback((enabled: boolean) => {
    setAutoUpdateEnabled(enabled);
    setAutoUpdateDisabled(!enabled);
  }, []);

  const handleCheckNow = useCallback(async () => {
    if (!(window as any).__TAURI_INTERNALS__) return;
    setUpdateCheckState('checking');
    try {
      const { check } = await import('@tauri-apps/plugin-updater');
      const update = await check();
      setUpdateCheckState(update ? 'available' : 'latest');
      setTimeout(() => setUpdateCheckState('idle'), 4000);
    } catch {
      setUpdateCheckState('idle');
    }
  }, []);

  const [memoryStatus, setMemoryStatus] = useState<MemoryStatus>({ kind: 'loading' });
  const memoryRequestId = useRef(0);
  const [memoryEnabled, setMemoryEnabled] = useState(() => {
    try { return localStorage.getItem('openjarvis-memory-enabled') !== 'false'; } catch { return true; }
  });
  const [memoryBackend, setMemoryBackend] = useState(() => {
    try { return localStorage.getItem('openjarvis-memory-backend') || 'sqlite'; } catch { return 'sqlite'; }
  });
  const [memoryTopK, setMemoryTopK] = useState(() => {
    try { return parseInt(localStorage.getItem('openjarvis-memory-top-k') || '5'); } catch { return 5; }
  });
  const [memoryMinScore, setMemoryMinScore] = useState(() => {
    try { return parseFloat(localStorage.getItem('openjarvis-memory-min-score') || '0.1'); } catch { return 0.1; }
  });
  const [memoryMaxTokens, setMemoryMaxTokens] = useState(() => {
    try { return parseInt(localStorage.getItem('openjarvis-memory-max-tokens') || '2048'); } catch { return 2048; }
  });

  const [srcKind, setSrcKind] = useState<InferenceSource['kind']>('ollama');
  const [customHost, setCustomHost] = useState('http://localhost:1234/v1');
  const [customModel, setCustomModel] = useState('');
  const [customEngine, setCustomEngine] = useState('lmstudio');
  const [customKey, setCustomKey] = useState('');
  const [srcMsg, setSrcMsg] = useState('');

  useEffect(() => {
    getInferenceSource().then((s) => {
      setSrcKind(s.kind);
      if (s.host) setCustomHost(s.host);
      if (s.model) setCustomModel(s.model);
      if (s.engine) setCustomEngine(s.engine);
    }).catch(() => {});
  }, []);

  const saveSource = useCallback(async () => {
    try {
      if (srcKind === 'custom') {
        await setInferenceSource({ kind: 'custom', host: customHost, model: customModel, engine: customEngine, apiKey: customKey || undefined });
      } else {
        await setInferenceSource({ kind: 'ollama' });
      }
      setSrcMsg(tr("Saved — restart the app to apply."));
    } catch (e: any) {
      setSrcMsg(e?.message ?? 'Failed to save.');
    }
  }, [srcKind, customHost, customModel, customEngine, customKey]);

  const refreshMemoryStatus = useCallback(async () => {
    const requestId = ++memoryRequestId.current;
    setMemoryStatus({ kind: 'loading' });
    try {
      const stats = await getMemoryStats();
      if (requestId === memoryRequestId.current) {
        setMemoryStatus({ kind: 'ready', stats });
      }
    } catch (error) {
      if (requestId === memoryRequestId.current) {
        setMemoryStatus({
          kind: 'error',
          message: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }, []);

  useEffect(() => {
    void refreshMemoryStatus();
    const onFocus = () => { void refreshMemoryStatus(); };
    window.addEventListener('focus', onFocus);
    return () => {
      window.removeEventListener('focus', onFocus);
      ++memoryRequestId.current;
    };
  }, [refreshMemoryStatus, settings.apiUrl]);

  useEffect(() => {
    checkHealth().then(setHealthy);
    fetchSpeechHealth()
      .then((h) => setSpeechBackendAvailable(h.available))
      .catch(() => setSpeechBackendAvailable(false));
    fetchTtsHealth()
      .then((h) => setTtsBackend(h))
      .catch(() => setTtsBackend({ available: false }));
  }, []);

  const showSaved = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  };

  const handleExport = () => {
    const data = localStorage.getItem('openjarvis-conversations') || '{}';
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `openjarvis-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        try {
          const data = JSON.parse(ev.target?.result as string);
          if (data.version === 1) {
            localStorage.setItem('openjarvis-conversations', JSON.stringify(data));
            useAppStore.getState().loadConversations();
            showSaved();
          }
        } catch {}
      };
      reader.readAsText(file);
    };
    input.click();
  };

  const [confirmClear, setConfirmClear] = useState(false);
  const handleClear = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3000);
      return;
    }
    localStorage.removeItem('openjarvis-conversations');
    useAppStore.getState().loadConversations();
    setConfirmClear(false);
    showSaved();
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-10">
      <div className="max-w-2xl mx-auto">
        <header className="mb-6">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-semibold" style={{ color: 'var(--color-text)' }}>
              {tr("Settings")}
            </h1>
            {saved && (
              <span className="flex items-center gap-1 text-xs px-2 py-1 rounded-full" style={{
                background: 'var(--color-accent-subtle)',
                color: 'var(--color-success)',
              }}>
                <Check size={12} /> {tr("Saved")}
              </span>
            )}
          </div>
          <p className="text-sm mt-2 max-w-2xl" style={{ color: 'var(--color-text-secondary)' }}>
            {tr("App preferences — appearance, model defaults, keyboard shortcuts, and data management.")}
          </p>
        </header>

        <div className="flex flex-col gap-4">
          <Section title={language==='sk-SK'?'Jazyk a tím agentov':'Language and agent team'}>
            <SettingRow label={tr("Language you speak")}>
              <select className="rounded border p-2" style={{background:'var(--color-surface)',color:'var(--color-text)'}} value={language} onChange={e=>void chooseLanguage(e.target.value)}>
                <option value="sk-SK">Slovenčina</option>
                <option value="en-IN">English (India)</option><option value="en-US">English (US)</option><option value="en-GB">English (UK)</option>
                <option value="hi-IN">Hindi</option><option value="es-ES">Español</option><option value="it-IT">Italiano</option><option value="pt-BR">Português (Brasil)</option>
              </select>
            </SettingRow>
            {langError&&<p role="alert">{language==='sk-SK'?'Nastavenie sa nepodarilo synchronizovať s počítačom.':'Could not sync with desktop.'}</p>}
            <button type="button" className="cursor-pointer rounded border px-3 py-2" onClick={()=>setTeam(true)}>{tr("Agent team · models and API")}</button>
            {team&&<Team lang={language} localOnly={localTeam} onClose={()=>setTeam(false)}/>}
          </Section>
          {/* Appearance */}
          <Section title={tr("Appearance")}>
            <SettingRow label={tr("Ultron's look")} description={tr("The orb, or the humanoid 3D hologram (Sentinel mode). Shown in the Ultron window. You can also just say “change to humanoid” or “back to the orb”.")}>
              <div className="flex gap-1 p-0.5 rounded-lg" style={{ background: 'var(--color-bg-secondary)' }}>
                {[['orb', tr("Orb")], ['humanoid', tr("Humanoid")]].map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => switchAvatar(value)}
                    aria-pressed={avatar === value}
                    className="px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer"
                    style={{
                      background: avatar === value ? 'var(--color-surface)' : 'transparent',
                      color: avatar === value ? 'var(--color-text)' : 'var(--color-text-tertiary)',
                      // the surface and the track are the same colour in dark mode: a hairline marks it
                      boxShadow: avatar === value ? 'var(--shadow-sm), inset 0 0 0 1px var(--color-border)' : 'none',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </SettingRow>
            <SettingRow label={tr("Theme")} description={tr("Choose how Ultron looks")}>
              <div className="flex gap-1 p-0.5 rounded-lg" style={{ background: 'var(--color-bg-secondary)' }}>
                {themeOptions.map((opt) => {
                  const isActive = settings.theme === opt.value;
                  return (
                    <button
                      key={opt.value}
                      onClick={() => { updateSettings({ theme: opt.value }); showSaved(); }}
                      aria-pressed={isActive}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        background: isActive ? 'var(--color-surface)' : 'transparent',
                        color: isActive ? 'var(--color-text)' : 'var(--color-text-tertiary)',
                        boxShadow: isActive ? 'var(--shadow-sm), inset 0 0 0 1px var(--color-border)' : 'none',
                      }}
                    >
                      <opt.icon size={14} />
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </SettingRow>
            <SettingRow label={tr("Font size")}>
              <select
                value={settings.fontSize}
                onChange={(e) => { updateSettings({ fontSize: e.target.value as any }); showSaved(); }}
                className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer"
                style={{
                  background: 'var(--color-bg-secondary)',
                  color: 'var(--color-text)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <option value="small">{tr("Small")}</option>
                <option value="default">{tr("Default")}</option>
                <option value="large">{tr("Large")}</option>
              </select>
            </SettingRow>
            <SettingRow
              label={tr("Time zone")}
              description={`Dates and times in answers use this zone. Now: ${resolveTimeZone(settings.timeZone)} (${utcOffsetLabel(resolveTimeZone(settings.timeZone))})`}
            >
              <select
                aria-label={tr("Time zone")}
                value={settings.timeZone}
                onChange={(e) => { updateSettings({ timeZone: e.target.value }); showSaved(); }}
                className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer max-w-[14rem]"
                style={{
                  background: 'var(--color-bg-secondary)',
                  color: 'var(--color-text)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <option value="">{tr("Automatic (")}{deviceTimeZone()})</option>
                {timeZones.map((zone) => (
                  <option key={zone} value={zone}>{zone}</option>
                ))}
              </select>
            </SettingRow>
          </Section>

          {/* Connection */}
          <Section title={tr("Connection")}>
            <SettingRow label={tr("Server status")} description={serverInfo ? `${serverInfo.engine} / ${serverInfo.model}` : tr("Not connected")}>
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ background: healthy === true ? 'var(--color-success)' : healthy === false ? 'var(--color-error)' : 'var(--color-text-tertiary)' }}
                />
                <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  {healthy === true ? tr("Connected") : healthy === false ? tr("Disconnected") : tr("Checking...")}
                </span>
              </div>
            </SettingRow>
            <SettingRow label={tr("API URL")} description={tr("Set if backend runs on a different port or host")}>
              <input
                type="text"
                value={settings.apiUrl}
                onChange={(e) => { updateSettings({ apiUrl: e.target.value }); showSaved(); }}
                placeholder="http://localhost:8000"
                className="text-sm px-3 py-1.5 rounded-lg outline-none w-56"
                style={{
                  background: 'var(--color-bg-secondary)',
                  color: 'var(--color-text)',
                  border: '1px solid var(--color-border)',
                }}
              />
            </SettingRow>
            <SettingRow label={tr("API key")} description={tr("Required only if the server was started with an API key")}>
              <input
                type="password"
                value={settings.apiKey}
                onChange={(e) => { updateSettings({ apiKey: e.target.value }); showSaved(); }}
                placeholder={tr("OPENJARVIS_API_KEY")}
                autoComplete="off"
                className="text-sm px-3 py-1.5 rounded-lg outline-none w-56"
                style={{
                  background: 'var(--color-bg-secondary)',
                  color: 'var(--color-text)',
                  border: '1px solid var(--color-border)',
                }}
              />
            </SettingRow>
          </Section>

          {/* Inference source */}
          <Section title={tr("Inference source")}>
            <SettingRow label={tr("Source")} description={tr("Where the app runs models. Applies after restart.")}>
              <select
                value={srcKind}
                onChange={(e) => { setSrcKind(e.target.value as InferenceSource['kind']); setSrcMsg(''); }}
                className="text-sm px-3 py-1.5 rounded-lg outline-none w-56"
                style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}
              >
                <option value="ollama">{tr("Bundled Ollama (default)")}</option>
                <option value="custom">{tr("Custom OpenAI-compatible server")}</option>
              </select>
            </SettingRow>
            {srcKind === 'custom' && (
              <>
                <SettingRow label={tr("Server URL")} description={tr("e.g. LM Studio: http://localhost:1234/v1")}>
                  <input type="text" value={customHost} onChange={(e) => { setCustomHost(e.target.value); setSrcMsg(''); }} placeholder="http://localhost:1234/v1"
                    className="text-sm px-3 py-1.5 rounded-lg outline-none w-56"
                    style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }} />
                </SettingRow>
                <SettingRow label={tr("Model")} description={tr("Model id served by your endpoint")}>
                  <input type="text" value={customModel} onChange={(e) => { setCustomModel(e.target.value); setSrcMsg(''); }} placeholder="qwen2.5-7b-instruct"
                    className="text-sm px-3 py-1.5 rounded-lg outline-none w-56"
                    style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }} />
                </SettingRow>
                <SettingRow label={tr("Server type")} description={tr("OpenAI-compatible engine")}>
                  <select value={customEngine} onChange={(e) => { setCustomEngine(e.target.value); setSrcMsg(''); }}
                    className="text-sm px-3 py-1.5 rounded-lg outline-none w-56"
                    style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}>
                    <option value="lmstudio">{tr("LM Studio")}</option>
                    <option value="vllm">vLLM</option>
                    <option value="sglang">{tr("SGLang")}</option>
                    <option value="llamacpp">llama.cpp</option>
                    <option value="mlx">{tr("MLX")}</option>
                  </select>
                </SettingRow>
                <SettingRow label={tr("API key (optional)")} description={tr("Only if your server requires one")}>
                  <input type="password" value={customKey} onChange={(e) => { setCustomKey(e.target.value); setSrcMsg(''); }} placeholder={tr("leave blank if none")}
                    className="text-sm px-3 py-1.5 rounded-lg outline-none w-56"
                    style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }} />
                </SettingRow>
              </>
            )}
            <SettingRow label="" description={srcMsg}>
              <button onClick={saveSource}
                className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer"
                // dark text on the accent: 5.4:1 on the light cyan, 11:1 on the dark one (light text failed both ways)
                style={{ background: 'var(--color-accent, var(--color-bg-tertiary))', color: '#09090b', border: '1px solid var(--color-border)' }}>
                {tr("Save inference source")}
              </button>
            </SettingRow>
          </Section>

          {/* AI and connection — the graphical setup (OpenUltron SK) */}
          <Section title={tr("AI and connection")}>
            <AiConnectionSettings onSlovakChange={(enabled) => {
              if (enabled || language === 'sk-SK') void chooseLanguage(enabled ? 'sk-SK' : 'en-IN');
            }} />
          </Section>

          {/* Models */}
          <Section title={tr("Models")}>
            <SettingRow label={tr("Local models (Ollama)")} description={tr("Models available for local inference")}>
              <OllamaModelList />
            </SettingRow>
            <div className="text-xs mt-2 px-1" style={{ color: 'var(--color-text-tertiary)' }}>
              {tr("Run")} <code className="px-1 py-0.5 rounded text-[11px]" style={{ background: 'var(--color-bg-tertiary)' }}>ollama pull &lt;model-name&gt;</code> {tr("in your terminal to add more models")}
            </div>
            <SettingRow label={tr("Cloud providers")} description={tr("Green dot means API key is configured")}>
              <div className="flex flex-wrap gap-3">
                <CloudProviderStatus label={tr("OpenAI")} keyName="OPENAI_API_KEY" />
                <CloudProviderStatus label={tr("Anthropic")} keyName="ANTHROPIC_API_KEY" />
                <CloudProviderStatus label={tr("Google")} keyName="GEMINI_API_KEY" />
                <CloudProviderStatus label={tr("OpenRouter")} keyName="OPENROUTER_API_KEY" />
                <CloudProviderStatus label={tr("Atlas Cloud")} keyName="ATLASCLOUD_API_KEY" />
              </div>
            </SettingRow>
          </Section>

          {/* API Keys */}
          <Section title={tr("API Keys")}>
            <button type="button" className="cursor-pointer rounded border px-3 py-2" onClick={() => setTeam(true)}>{tr("Agent team · models and API")}</button>
            <SettingRow label={tr("OpenAI")} description={tr("GPT-4, GPT-3.5, etc.")}>
              <ApiKeyInput keyName="OPENAI_API_KEY" placeholder="sk-..." />
            </SettingRow>
            <SettingRow label={tr("Anthropic")} description={tr("Claude models")}>
              <ApiKeyInput keyName="ANTHROPIC_API_KEY" placeholder="sk-ant-..." />
            </SettingRow>
            <SettingRow label={tr("Google")} description={tr("Gemini models")}>
              <ApiKeyInput keyName="GEMINI_API_KEY" placeholder={tr("AI...")} />
            </SettingRow>
            <SettingRow label={tr("OpenRouter")} description={tr("Multi-provider routing")}>
              <ApiKeyInput keyName="OPENROUTER_API_KEY" placeholder="sk-or-..." />
            </SettingRow>
            <SettingRow label={tr("Atlas Cloud")} description={tr("Models routed through Atlas Cloud")}>
              <ApiKeyInput keyName="ATLASCLOUD_API_KEY" placeholder={tr("Atlas Cloud API key")} />
            </SettingRow>
          </Section>

          {/* Tools */}
          <Section title={tr("Tools")}>
            <SettingRow label={tr("Web Search")} description={tr("Tavily key for web search tool")}>
              <ApiKeyInput keyName="TAVILY_API_KEY" placeholder="tvly-..." toolName="web_search" />
            </SettingRow>
          </Section>

          {/* Memory */}
          <Section title={tr("Memory")}>
            <MemoryStatusRow status={memoryStatus} onRetry={() => { void refreshMemoryStatus(); }} />
            <SettingRow label={tr("Use memory context")} description={tr("Automatically inject relevant memories into conversations")}>
              <button
                onClick={() => {
                  const next = !memoryEnabled;
                  setMemoryEnabled(next);
                  try { localStorage.setItem('openjarvis-memory-enabled', String(next)); } catch {}
                  showSaved();
                }}
                className="relative w-11 h-6 rounded-full transition-colors cursor-pointer"
                style={{
                  background: memoryEnabled ? 'var(--color-accent)' : 'var(--color-bg-tertiary)',
                }}
              >
                <span
                  className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform bg-white"
                  style={{
                    transform: memoryEnabled ? 'translateX(20px)' : tr("translateX(0)"),
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  }}
                />
              </button>
            </SettingRow>
            <SettingRow label={tr("Memory backend")} description={tr("Which retrieval engine to use")}>
              <select
                value={memoryBackend}
                onChange={(e) => {
                  setMemoryBackend(e.target.value);
                  try { localStorage.setItem('openjarvis-memory-backend', e.target.value); } catch {}
                  showSaved();
                }}
                className="text-sm px-3 py-1.5 rounded-lg outline-none cursor-pointer"
                style={{
                  background: 'var(--color-bg-secondary)',
                  color: 'var(--color-text)',
                  border: '1px solid var(--color-border)',
                }}
              >
                <option value="sqlite">sqlite</option>
                <option value="faiss">faiss</option>
                <option value="bm25">bm25</option>
                <option value="colbert">colbert</option>
                <option value="hybrid">hybrid</option>
              </select>
            </SettingRow>
            <SettingRow label={tr("Results to inject")} description={`${memoryTopK}`}>
              <input
                type="range"
                min="1"
                max="20"
                step="1"
                value={memoryTopK}
                onChange={(e) => {
                  const v = parseInt(e.target.value);
                  setMemoryTopK(v);
                  try { localStorage.setItem('openjarvis-memory-top-k', String(v)); } catch {}
                  showSaved();
                }}
                className="w-32 cursor-pointer accent-[var(--color-accent)]"
              />
            </SettingRow>
            <SettingRow label={tr("Min relevance score")} description={`${memoryMinScore}`}>
              <input
                type="range"
                min="0"
                max="1"
                step="0.05"
                value={memoryMinScore}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setMemoryMinScore(v);
                  try { localStorage.setItem('openjarvis-memory-min-score', String(v)); } catch {}
                  showSaved();
                }}
                className="w-32 cursor-pointer accent-[var(--color-accent)]"
              />
            </SettingRow>
            <SettingRow label={tr("Max context tokens")} description={`${memoryMaxTokens}`}>
              <input
                type="range"
                min="256"
                max="8192"
                step="256"
                value={memoryMaxTokens}
                onChange={(e) => {
                  const v = parseInt(e.target.value);
                  setMemoryMaxTokens(v);
                  try { localStorage.setItem('openjarvis-memory-max-tokens', String(v)); } catch {}
                  showSaved();
                }}
                className="w-32 cursor-pointer accent-[var(--color-accent)]"
              />
            </SettingRow>
          </Section>

          {/* Model defaults */}
          <Section title={tr("Model Defaults")}>
            <SettingRow label={tr("Temperature")} description={`${settings.temperature}`}>
              <input
                type="range"
                min="0"
                max="2"
                step="0.1"
                value={settings.temperature}
                onChange={(e) => { updateSettings({ temperature: parseFloat(e.target.value) }); showSaved(); }}
                className="w-32 cursor-pointer accent-[var(--color-accent)]"
              />
            </SettingRow>
            <SettingRow label={tr("Max tokens")} description={`${settings.maxTokens}`}>
              <input
                type="range"
                min="256"
                max="32768"
                step="256"
                value={settings.maxTokens}
                onChange={(e) => { updateSettings({ maxTokens: parseInt(e.target.value) }); showSaved(); }}
                className="w-32 cursor-pointer accent-[var(--color-accent)]"
              />
            </SettingRow>
          </Section>

          {/* Speech */}
          <Section title={tr("Speech")}>
            <SettingRow label={tr("Speech-to-Text")} description={tr("Enable microphone input for voice dictation")}>
              <button
                onClick={() => { updateSettings({ speechEnabled: !settings.speechEnabled }); showSaved(); }}
                role="switch"
                aria-checked={!!settings.speechEnabled}
                className="relative w-11 h-6 rounded-full transition-colors cursor-pointer"
                style={{
                  background: settings.speechEnabled ? 'var(--color-accent)' : 'var(--color-bg-tertiary)',
                }}
              >
                <span
                  className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform bg-white"
                  style={{
                    transform: settings.speechEnabled ? 'translateX(20px)' : tr("translateX(0)"),
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  }}
                />
              </button>
            </SettingRow>
            <SettingRow label={tr("Text-to-Speech")} description={tr("Show a read-aloud button on assistant replies")}>
              <button
                onClick={() => { updateSettings({ voiceOutputEnabled: !settings.voiceOutputEnabled }); showSaved(); }}
                role="switch"
                aria-checked={!!settings.voiceOutputEnabled}
                className="relative w-11 h-6 rounded-full transition-colors cursor-pointer"
                style={{
                  background: settings.voiceOutputEnabled ? 'var(--color-accent)' : 'var(--color-bg-tertiary)',
                }}
              >
                <span
                  className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform bg-white"
                  style={{
                    transform: settings.voiceOutputEnabled ? 'translateX(20px)' : tr("translateX(0)"),
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  }}
                />
              </button>
            </SettingRow>
            <SettingRow label={tr("Speak replies automatically")} description={tr("Read every assistant reply aloud as soon as it finishes")}>
              <button
                onClick={() => { updateSettings({ voiceAutoplay: !settings.voiceAutoplay }); showSaved(); }}
                disabled={!settings.voiceOutputEnabled}
                role="switch"
                aria-checked={!!(settings.voiceAutoplay && settings.voiceOutputEnabled)}
                className="relative w-11 h-6 rounded-full transition-colors cursor-pointer"
                style={{
                  background: settings.voiceAutoplay && settings.voiceOutputEnabled ? 'var(--color-accent)' : 'var(--color-bg-tertiary)',
                  opacity: settings.voiceOutputEnabled ? 1 : 0.4,
                  cursor: settings.voiceOutputEnabled ? 'pointer' : 'default',
                }}
              >
                <span
                  className="absolute top-0.5 left-0.5 w-5 h-5 rounded-full transition-transform bg-white"
                  style={{
                    transform: settings.voiceAutoplay && settings.voiceOutputEnabled ? 'translateX(20px)' : tr("translateX(0)"),
                    boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                  }}
                />
              </button>
            </SettingRow>
            <SettingRow label={tr("Voice")} description={tr("Backend and voice used for spoken replies")}>
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    background: ttsBackend?.available ? 'var(--color-success)' : 'var(--color-text-tertiary)',
                  }}
                />
                <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  {ttsBackend === null ? tr("Checking...")
                    : ttsBackend.available ? `${ttsBackend.backend}${ttsBackend.voice_id ? ` / ${ttsBackend.voice_id}` : ''}`
                    : tr("Not configured")}
                </span>
              </div>
            </SettingRow>
            <SettingRow label={tr("Backend status")} description={tr("Requires Whisper, Deepgram, or another speech backend")}>
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{
                    background: speechBackendAvailable === true ? 'var(--color-success)'
                      : speechBackendAvailable === false ? 'var(--color-text-tertiary)'
                      : 'var(--color-text-tertiary)',
                  }}
                />
                <span className="text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                  {speechBackendAvailable === null ? tr("Checking...")
                    : speechBackendAvailable ? tr("Available")
                    : tr("Not configured")}
                </span>
              </div>
            </SettingRow>
            {!speechBackendAvailable && speechBackendAvailable !== null && (
              <div className="text-xs mt-2 px-1" style={{ color: 'var(--color-text-tertiary)' }}>
                {tr("Set up a speech backend to use voice input. See the")} <a href="https://codeWithNitish01.github.io/OpenUltron/user-guide/tools/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-accent)' }}>documentation</a> {tr("for details.")}
              </div>
            )}
          </Section>

          {/* Data */}
          <Section title={tr("Data")}>
            <SettingRow label={tr("Conversations")} description={`${conversations.length} stored locally`}>
              <div className="flex gap-2">
                <button
                  onClick={handleExport}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                  style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-bg-tertiary)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--color-bg-secondary)')}
                >
                  <Download size={12} /> {tr("Export")}
                </button>
                <button
                  onClick={handleImport}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                  style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = 'var(--color-bg-tertiary)')}
                  onMouseLeave={(e) => (e.currentTarget.style.background = 'var(--color-bg-secondary)')}
                >
                  <Upload size={12} /> {tr("Import")}
                </button>
              </div>
            </SettingRow>
            <SettingRow label={tr("Clear all data")} description={tr("Permanently delete all conversations")}>
              <button
                onClick={handleClear}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer"
                style={{
                  color: confirmClear ? 'white' : 'var(--color-error)',
                  background: confirmClear ? 'var(--color-error)' : 'transparent',
                  border: '1px solid var(--color-error)',
                }}
                onMouseEnter={(e) => { if (!confirmClear) e.currentTarget.style.background = 'rgba(220,38,38,0.1)'; }}
                onMouseLeave={(e) => { if (!confirmClear) e.currentTarget.style.background = 'transparent'; }}
              >
                <Trash2 size={12} /> {confirmClear ? tr("Click again to confirm") : tr("Clear")}
              </button>
            </SettingRow>
          </Section>

          {/* Updates */}
          <Section title={tr("Updates")}>
            <SettingRow label={tr("Auto-update")} description={tr("Check for new desktop builds automatically every 30 minutes")}>
              <button
                onClick={() => handleAutoUpdateToggle(!autoUpdateEnabled)}
                className="relative inline-flex h-5 w-9 items-center rounded-full transition-colors"
                style={{ background: autoUpdateEnabled ? 'var(--color-accent)' : 'var(--color-bg-tertiary)', border: '1px solid var(--color-border)' }}
              >
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full transition-transform"
                  style={{
                    background: 'white',
                    transform: autoUpdateEnabled ? 'translateX(18px)' : 'translateX(2px)',
                  }}
                />
              </button>
            </SettingRow>
            <SettingRow label={tr("Check for updates")} description={tr("Manually check for a new version right now")}>
              <button
                onClick={handleCheckNow}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors"
                style={{ background: 'var(--color-bg-tertiary)', border: '1px solid var(--color-border)', color: 'var(--color-text)', cursor: 'pointer' }}
                disabled={updateCheckState === 'checking'}
              >
                <RefreshCw size={12} className={updateCheckState === 'checking' ? 'animate-spin' : ''} />
                {updateCheckState === 'checking' && 'Checking...'}
                {updateCheckState === 'available' && 'Update available — see banner above'}
                {updateCheckState === 'latest' && 'Already up to date'}
                {updateCheckState === 'idle' && 'Check now'}
              </button>
            </SettingRow>
          </Section>

          {/* About */}
          <Section title={tr("About")}>
            <div className="text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              <p className="mb-2">
                <span className="font-semibold" style={{ color: 'var(--color-text)' }}>{tr("Ultron")}</span> {tr("— Programming abstractions for on-device AI.")}
              </p>
              <p className="text-xs" style={{ color: 'var(--color-text-tertiary)' }}>
                {tr("Part of Intelligence Per Watt, a research initiative at Stanford SAIL.")}
              </p>
              <div className="flex gap-3 mt-3 text-xs">
                <a
                  href="https://openjarvis.stanford.edu/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--color-accent)' }}
                >
                  {tr("Project site")}
                </a>
                <a
                  href="https://codeWithNitish01.github.io/OpenUltron/"
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--color-accent)' }}
                >
                  {tr("Documentation")}
                </a>
              </div>
            </div>
          </Section>
        </div>
      </div>
    </div>
  );
}
