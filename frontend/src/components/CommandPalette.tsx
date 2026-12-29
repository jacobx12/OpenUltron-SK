import { useState, useRef, useEffect, useCallback } from 'react';
import { tr } from '../lib/ui';
import { Search, Cpu, X, Download, Loader2, Trash2, Check, Cloud, Key, Eye, EyeOff } from 'lucide-react';
import { useAppStore } from '../lib/store';
import {
  pullModel,
  deleteModel,
  fetchModels,
  getConnectionModels,
  getConnectionSettings,
  saveConnectionSettings,
  testConnectionKey,
  fetchOpenRouterCatalog,
  type ConnectionModel,
  type ConnectionSettings,
  type OpenRouterPrice,
} from '../lib/api';
import {
  CONNECTION_BY_ENV_KEY,
  providerFacingModelId,
} from '../lib/cloudModels';
import {
  ATLAS_PROVIDER,
  PROVIDER_GROUP_LABELS,
  buildProviderGroups,
  isBrainPick,
  pickBrain,
} from '../lib/providerModels';
import { ModelPriceTag } from './ModelPriceTag';
import { applyModelSelection } from '../lib/modelSelection';

/** Popular models that users can download from the catalogue. */
const CATALOGUE_MODELS = [
  { id: 'qwen3.5:0.8b', size: tr("~1 GB"), desc: tr("Qwen 3.5 0.8B — fast, lightweight") },
  { id: 'qwen3.5:2b', size: tr("~2.7 GB"), desc: tr("Qwen 3.5 2B") },
  { id: 'qwen3.5:4b', size: tr("~3.4 GB"), desc: tr("Qwen 3.5 4B — recommended default") },
  { id: 'qwen3.5:9b', size: tr("~6.6 GB"), desc: tr("Qwen 3.5 9B") },
  { id: 'qwen3.5:27b', size: tr("~17 GB"), desc: tr("Qwen 3.5 27B") },
  { id: 'qwen3.5:35b', size: tr("~24 GB"), desc: tr("Qwen 3.5 35B") },
  { id: 'qwen3.5:122b', size: tr("~81 GB"), desc: tr("Qwen 3.5 122B — largest") },
  { id: 'llama3.3:latest', size: tr("~4.9 GB"), desc: tr("Llama 3.3 8B") },
  { id: 'mistral:latest', size: tr("~4.1 GB"), desc: tr("Mistral 7B") },
  { id: 'gemma3:latest', size: tr("~3.3 GB"), desc: tr("Gemma 3 4B") },
  { id: 'deepseek-r1:7b', size: tr("~4.7 GB"), desc: tr("DeepSeek R1 7B") },
  { id: 'phi4:latest', size: tr("~9.1 GB"), desc: tr("Phi-4 14B") },
];

/** Cloud provider definitions */
interface CloudProvider {
  name: string;
  envKey: string;
  models: Array<{ id: string; desc: string }>;
}

const CLOUD_PROVIDERS: CloudProvider[] = [
  {
    name: tr("OpenAI"),
    envKey: tr("OPENAI_API_KEY"),
    models: [
      { id: 'gpt-4o', desc: tr("GPT-4o — fast, multimodal") },
      { id: 'gpt-4o-mini', desc: tr("GPT-4o Mini — cheap, fast") },
      { id: 'o3-mini', desc: tr("o3-mini — reasoning") },
    ],
  },
  {
    name: tr("Anthropic"),
    envKey: tr("ANTHROPIC_API_KEY"),
    models: [
      { id: 'claude-sonnet-4-6', desc: tr("Claude Sonnet 4.6 — balanced") },
      { id: 'claude-opus-4-6', desc: tr("Claude Opus 4.6 — most capable") },
      { id: 'claude-haiku-4-5', desc: tr("Claude Haiku 4.5 — fastest") },
    ],
  },
  {
    name: tr("Google"),
    envKey: tr("GEMINI_API_KEY"),
    models: [
      { id: 'gemini-3.8-flash', desc: tr("Gemini 3.8 Flash — fast") },
      { id: 'gemini-3.1-pro-preview', desc: tr("Gemini 3.1 Pro Preview — reasoning") },
      { id: 'gemini-3.1-flash-lite', desc: tr("Gemini 3.1 Flash Lite — lightweight") },
    ],
  },
  {
    name: tr("OpenRouter"),
    envKey: tr("OPENROUTER_API_KEY"),
    models: [
      { id: 'openrouter/auto', desc: tr("Auto — best model for the task") },
      { id: 'openrouter/anthropic/claude-sonnet-4.5', desc: tr("Claude Sonnet 4.5 via OpenRouter") },
      { id: 'openrouter/deepseek/deepseek-r1-0528', desc: tr("DeepSeek R1 via OpenRouter") },
    ],
  },
  {
    name: tr("Atlas Cloud"),
    envKey: tr("ATLASCLOUD_API_KEY"),
    models: [
      { id: 'atlascloud/openai/gpt-4.1-mini', desc: tr("GPT-4.1 Mini via Atlas Cloud") },
      { id: 'atlascloud/deepseek-ai/deepseek-v3.2', desc: tr("DeepSeek V3.2 via Atlas Cloud") },
      { id: 'atlascloud/Qwen/Qwen3-235B-A22B-Instruct-2507', desc: tr("Qwen3 235B via Atlas Cloud") },
    ],
  },
];

type Tab = 'installed' | 'catalogue' | 'cloud';

export function CommandPalette() {
  const [query, setQuery] = useState('');
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [tab, setTab] = useState<Tab>('installed');
  const [pulling, setPulling] = useState<string | null>(null);
  const [pullError, setPullError] = useState<string | null>(null);
  const [pullSuccess, setPullSuccess] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [customModel, setCustomModel] = useState('');
  const [showKeys, setShowKeys] = useState<Record<string, boolean>>({});
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [cloudKeyError, setCloudKeyError] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  // The one key store for the whole app: the server's connection settings
  // (cloud-keys.env). The Settings section and Nastavenie.cmd read and
  // write the same file, so a key saved here is the key everywhere.
  const [connState, setConnState] = useState<ConnectionSettings | null>(null);
  // The connection catalogs per provider (1.3.0): the Installed list shows
  // every provider's models, not only the runtime's own list.
  const [catalogs, setCatalogs] = useState<Record<string, ConnectionModel[]>>({});
  const [keyChecks, setKeyChecks] = useState<
    Record<string, { state: 'testing' | 'online' | 'refused' | 'unknown'; detail: string }>
  >({});
  const [orCatalog, setOrCatalog] = useState<Record<string, OpenRouterPrice>>({});
  const [defaultNote, setDefaultNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const models = useAppStore((s) => s.models);
  const selectedModel = useAppStore((s) => s.selectedModel);
  const setSelectedModel = useAppStore((s) => s.setSelectedModel);
  const setModels = useAppStore((s) => s.setModels);
  const setCommandPaletteOpen = useAppStore((s) => s.setCommandPaletteOpen);

  const installedIds = new Set(models.map((m) => m.id));

  const refreshConnection = useCallback(async () => {
    try {
      setConnState(await getConnectionSettings());
      setCloudKeyError(null);
    } catch (e: any) {
      setCloudKeyError(e?.message || 'Failed to read connection settings');
    }
  }, []);

  /** The connection-settings provider a palette provider's key belongs to
   * (null = Atlas Cloud, a key-only entry there). */
  const connProviderOf = (p: CloudProvider): string | null =>
    CONNECTION_BY_ENV_KEY[p.envKey] ?? null;

  const keyEntryOf = (p: CloudProvider) => {
    const conn = connProviderOf(p);
    if (conn) return connState?.providers.find((x) => x.name === conn);
    return connState?.extra_keys.find((x) => x.name === 'atlascloud');
  };

  const filtered = tab === 'installed'
    ? (query
        ? models.filter((m) => m.id.toLowerCase().includes(query.toLowerCase()))
        : models)
    : tab === 'catalogue'
    ? CATALOGUE_MODELS.filter((m) =>
        !installedIds.has(m.id) &&
        (!query || m.id.toLowerCase().includes(query.toLowerCase()) || m.desc.toLowerCase().includes(query.toLowerCase()))
      )
    : []; // cloud tab doesn't use filtered

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    void refreshConnection();
  }, [refreshConnection]);

  useEffect(() => {
    if (!connState) return;
    let cancelled = false;
    for (const p of connState.providers) {
      if (catalogs[p.name] !== undefined) continue;
      getConnectionModels(p.name)
        .then((c) => {
          if (!cancelled) {
            setCatalogs((prev) => ({ ...prev, [p.name]: c.models }));
          }
        })
        .catch(() => {
          if (!cancelled) {
            setCatalogs((prev) => ({ ...prev, [p.name]: [] }));
          }
        });
    }
    return () => {
      cancelled = true;
    };
  }, [connState, catalogs]);

  useEffect(() => {
    // Real prices for the tags; if the catalog can't be read, models
    // simply show no price (never a guessed one).
    fetchOpenRouterCatalog()
      .then(setOrCatalog)
      .catch(() => {});
  }, []);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, tab]);

  useEffect(() => {
    if (pullSuccess) {
      const t = setTimeout(() => setPullSuccess(null), 3000);
      return () => clearTimeout(t);
    }
  }, [pullSuccess]);

  /** Model id -> connection provider, from the catalogs already fetched
   * for the provider groups: a catalog model is its provider's cloud
   * model, whatever its name looks like (plan point E). */
  const catalogProviderMap = useCallback((): Record<string, string> => {
    const map: Record<string, string> = {};
    for (const [provider, models] of Object.entries(catalogs)) {
      for (const m of models) map[m.id] = provider;
    }
    for (const p of CLOUD_PROVIDERS) {
      const conn = connProviderOf(p);
      for (const m of p.models) {
        map[m.id] = conn ?? ATLAS_PROVIDER;
      }
    }
    return map;
  }, [catalogs]);

  const handleSelect = async (modelId: string, owner?: string, provider?: string) => {
    const previousModel = selectedModel;
    setSelectedModel(modelId);
    setCommandPaletteOpen(false);

    if (modelId !== previousModel) {
      const { setModelLoading, addLogEntry } = useAppStore.getState();
      setModelLoading(true);
      addLogEntry({ timestamp: Date.now(), level: 'info', category: 'model', message: `Switching to ${modelId}...` });
      try {
        // Local models preload through Ollama; cloud models never do —
        // they become the brain through the connection settings instead
        // (applyModelSelection decides from the model's source).
        const outcome = await applyModelSelection({
          modelId,
          owner,
          provider,
          localModelIds: connState
            ? connState.ollama.models.map((m) => m.name)
            : undefined,
          catalogProviders: catalogProviderMap(),
          brains: connState
            ? connState.brains.map((b) => ({
                provider: b.provider,
                model: b.model,
                enabled: b.enabled,
              }))
            : undefined,
        });
        if (outcome.kind === 'local') {
          addLogEntry({ timestamp: Date.now(), level: 'info', category: 'model', message: `${modelId} loaded` });
        } else if (outcome.brainSaved) {
          addLogEntry({ timestamp: Date.now(), level: 'info', category: 'model', message: `${modelId} set as the brain (cloud model — no local preload)` });
          void refreshConnection();
        } else {
          addLogEntry({ timestamp: Date.now(), level: 'info', category: 'model', message: `${modelId} selected (cloud model — no local preload)` });
        }
      } catch (e: any) {
        addLogEntry({ timestamp: Date.now(), level: 'error', category: 'model', message: `Failed to load ${modelId}: ${e.message}` });
      } finally {
        setModelLoading(false);
      }
    }
  };

  const refreshModels = async () => {
    try {
      const m = await fetchModels();
      setModels(m);
    } catch {}
  };

  const handlePull = async (modelId: string) => {
    setPulling(modelId);
    setPullError(null);
    try {
      await pullModel(modelId);
      setPullSuccess(modelId);
      useAppStore.getState().addLogEntry({
        timestamp: Date.now(), level: 'info', category: 'model',
        message: `Downloaded ${modelId}`,
      });
      await refreshModels();
      setSelectedModel(modelId);
    } catch (e: any) {
      setPullError(e.message || 'Download failed');
      useAppStore.getState().addLogEntry({
        timestamp: Date.now(), level: 'error', category: 'model',
        message: `Download failed for ${modelId}: ${e.message}`,
      });
    } finally {
      setPulling(null);
    }
  };

  const handleDelete = async (modelId: string) => {
    setDeleting(modelId);
    try {
      await deleteModel(modelId);
      useAppStore.getState().addLogEntry({
        timestamp: Date.now(), level: 'info', category: 'model',
        message: `Deleted ${modelId}`,
      });
      await refreshModels();
      if (selectedModel === modelId) {
        const remaining = models.filter((m) => m.id !== modelId);
        if (remaining.length > 0) setSelectedModel(remaining[0].id);
      }
    } catch {} finally {
      setDeleting(null);
    }
  };

  const handleCustomPull = async () => {
    const name = customModel.trim();
    if (!name) return;
    await handlePull(name);
    setCustomModel('');
  };

  const handleSaveKey = async (provider: CloudProvider, value: string) => {
    const keyValue = value.trim();
    setSavingKey(provider.envKey);
    setCloudKeyError(null);

    try {
      // Saved through the server into cloud-keys.env — the same store the
      // Settings section and Nastavenie.cmd use, so the key survives a
      // restart and every part of the app sees it.
      const conn = connProviderOf(provider);
      if (conn) {
        await saveConnectionSettings({ api_key_provider: conn, api_key: keyValue });
      } else {
        await saveConnectionSettings({ atlascloud_api_key: keyValue });
      }
      setApiKeys((prev) => ({ ...prev, [provider.envKey]: '' }));
      await refreshConnection();
      useAppStore.getState().addLogEntry({
        timestamp: Date.now(), level: 'info', category: 'model',
        message: `${provider.name} API key ${keyValue ? 'saved' : 'removed'}. Refreshing model list...`,
      });
      await refreshModels();
    } catch (e: any) {
      setCloudKeyError(e?.message || `Failed to save ${provider.name} API key`);
    } finally {
      setSavingKey(null);
    }
  };

  const handleTestKey = async (provider: CloudProvider) => {
    const conn = connProviderOf(provider) ?? 'atlascloud';
    const draft = (apiKeys[provider.envKey] || '').trim();
    setKeyChecks((prev) => ({
      ...prev,
      [provider.envKey]: { state: 'testing', detail: '' },
    }));
    try {
      const r = await testConnectionKey({
        provider: conn,
        api_key: draft || undefined,
        model: providerFacingModelId(conn, provider.models[0].id),
      });
      setKeyChecks((prev) => ({
        ...prev,
        [provider.envKey]: {
          state: r.ok === true ? 'online' : r.ok === false ? 'refused' : 'unknown',
          detail: r.detail,
        },
      }));
    } catch (e: any) {
      setKeyChecks((prev) => ({
        ...prev,
        [provider.envKey]: {
          state: 'unknown',
          detail: e?.message || 'Failed to test the key',
        },
      }));
    }
  };

  const handleSetDefault = async (provider: CloudProvider, modelId: string) => {
    const conn = connProviderOf(provider);
    if (!conn) return; // Atlas Cloud has no brain provider to default to
    const draft = (apiKeys[provider.envKey] || '').trim();
    const facing = providerFacingModelId(conn, modelId);
    setSavingKey(provider.envKey);
    setCloudKeyError(null);
    try {
      await saveConnectionSettings({
        provider: conn,
        brain_model: facing,
        ...(draft ? { api_key: draft } : {}),
      });
      if (draft) setApiKeys((prev) => ({ ...prev, [provider.envKey]: '' }));
      await refreshConnection();
      setDefaultNote(`${tr('Default brain')}: ${conn} · ${facing}`);
    } catch (e: any) {
      setCloudKeyError(e?.message || 'Failed to set the default');
    } finally {
      setSavingKey(null);
    }
  };

  const handleKeyBlur = (provider: CloudProvider) => {
    const draft = apiKeys[provider.envKey] || '';
    if (draft.trim()) void handleSaveKey(provider, draft);
  };

  /** A pick in the all-providers Installed list: the model becomes the
   * brain through the connection settings — slot 1 of the brain chain,
   * saved live like every Settings change (the previous first brain is
   * demoted, not deleted). Atlas Cloud has no brain provider there, so
   * its pick keeps the palette's own model selection, as before. */
  const handlePickBrain = async (provider: string, modelId: string) => {
    if (provider === ATLAS_PROVIDER) {
      void handleSelect(modelId, undefined, ATLAS_PROVIDER);
      return;
    }
    if (!connState) return;
    setPullError(null);
    try {
      const brains = pickBrain(
        connState.brains.map((b) => ({
          provider: b.provider,
          model: b.model,
          enabled: b.enabled,
        })),
        provider,
        modelId,
      );
      await saveConnectionSettings({ brains });
      await refreshConnection();
      setDefaultNote(
        `${tr('Default brain')}: ${PROVIDER_GROUP_LABELS[provider] ?? provider} · ${modelId}`,
      );
    } catch (e: any) {
      setPullError(e?.message || 'Failed to set the default');
    }
  };

  const atlasModels: ConnectionModel[] = (
    CLOUD_PROVIDERS.find((p) => p.envKey === 'ATLASCLOUD_API_KEY')?.models ?? []
  ).map((m) => ({
    id: m.id,
    name: m.desc,
    free: false,
    price_label: '',
    vision: null,
  }));
  const providerGroups = connState
    ? buildProviderGroups(connState, catalogs, atlasModels, query)
    : [];

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setCommandPaletteOpen(false);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIdx((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && tab === 'installed' && filtered.length > 0) {
      e.preventDefault();
      const model = filtered[selectedIdx] as (typeof models)[number];
      handleSelect(model.id, model.owned_by);
    }
  };

  const TAB_LABELS: Record<Tab, string> = {
    installed: `Installed Models (${models.length})`,
    catalogue: tr("Download"),
    cloud: tr("Cloud Models"),
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh]"
      onClick={() => setCommandPaletteOpen(false)}
    >
      <div className="fixed inset-0" style={{ background: 'rgba(0,0,0,0.5)' }} />

      <div
        className="relative w-full max-w-lg rounded-xl overflow-hidden"
        style={{
          background: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-lg)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Tabs */}
        <div className="flex" style={{ borderBottom: '1px solid var(--color-border)' }}>
          {(['installed', 'catalogue', 'cloud'] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className="flex-1 px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer"
              style={{
                color: tab === t ? 'var(--color-accent)' : 'var(--color-text-tertiary)',
                borderBottom: tab === t ? '2px solid var(--color-accent)' : '2px solid transparent',
                background: 'transparent',
              }}
            >
              {TAB_LABELS[t]}
            </button>
          ))}
        </div>

        {/* Search (not for cloud tab) */}
        {tab !== 'cloud' && (
          <div
            className="flex items-center gap-3 px-4 py-3"
            style={{ borderBottom: '1px solid var(--color-border)' }}
          >
            <Search size={18} style={{ color: 'var(--color-text-tertiary)' }} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={tab === 'installed' ? tr("Search installed models...") : tr("Search models to download...")}
              className="flex-1 bg-transparent outline-none text-sm"
              style={{ color: 'var(--color-text)' }}
            />
            <button
              onClick={() => setCommandPaletteOpen(false)}
              className="p-1 rounded cursor-pointer"
              style={{ color: 'var(--color-text-tertiary)' }}
            >
              <X size={16} />
            </button>
          </div>
        )}

        {/* Status messages */}
        {pullError && (
          <div className="px-4 py-2 text-xs" style={{ color: 'var(--color-error)', background: 'rgba(220,38,38,0.05)' }}>
            {pullError}
          </div>
        )}
        {pullSuccess && (
          <div className="px-4 py-2 text-xs flex items-center gap-1.5" style={{ color: 'var(--color-success)', background: 'color-mix(in srgb, var(--color-success) 5%, transparent)' }}>
            <Check size={12} /> {tr("Downloaded")} {pullSuccess} successfully
          </div>
        )}
        {tab === 'cloud' && cloudKeyError && (
          <div className="px-4 py-2 text-xs" style={{ color: 'var(--color-error)', background: 'rgba(220,38,38,0.05)' }}>
            {cloudKeyError}
          </div>
        )}

        {/* Results */}
        <div className="max-h-[400px] overflow-y-auto py-2">
          {tab === 'installed' ? (
            <>
            {defaultNote && (
              <div className="px-4 py-1.5 text-[11px] flex items-center gap-1.5" style={{ color: 'var(--color-success)' }}>
                <Check size={12} /> {defaultNote}
              </div>
            )}
            {filtered.length === 0 && !providerGroups.some((g) => g.models.length > 0) ? (
              <div className="px-4 py-6 text-center text-sm" style={{ color: 'var(--color-text-tertiary)' }}>
                {models.length === 0 && providerGroups.length === 0
                  ? tr("No models available — switch to \"Download\" to get started")
                  : tr("No matching models")}
              </div>
            ) : (
              (filtered as typeof models).map((model, idx) => {
                const isActive = model.id === selectedModel;
                const isSelected = idx === selectedIdx;
                const isDeleting = deleting === model.id;
                return (
                  <div
                    key={model.id}
                    className="flex items-center gap-3 w-full px-4 py-2.5 transition-colors"
                    style={{ background: isSelected ? 'var(--color-bg-secondary)' : 'transparent' }}
                    onMouseEnter={() => setSelectedIdx(idx)}
                  >
                    <button
                      onClick={() => handleSelect(model.id, model.owned_by)}
                      className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                      style={{ background: 'none', border: 'none', padding: 0 }}
                    >
                      {model.owned_by === 'litellm' ? (
                        <Cloud size={16} style={{ color: isActive ? 'var(--color-accent)' : 'var(--color-text-tertiary)' }} />
                      ) : (
                        <Cpu size={16} style={{ color: isActive ? 'var(--color-accent)' : 'var(--color-text-tertiary)' }} />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-sm truncate" style={{ color: isActive ? 'var(--color-accent)' : 'var(--color-text)', fontWeight: isActive ? 500 : 400 }}>
                          {model.id}
                        </div>
                      </div>
                      {isActive && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full" style={{ background: 'var(--color-accent-subtle)', color: 'var(--color-accent)' }}>
                          {tr("Active")}
                        </span>
                      )}
                    </button>
                    {model.owned_by !== 'litellm' && (
                      <button
                        onClick={() => handleDelete(model.id)}
                        disabled={isDeleting}
                        className="p-1 rounded transition-colors cursor-pointer"
                        style={{ color: 'var(--color-text-tertiary)', opacity: 0 }}
                        title={tr("Delete model")}
                        onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; e.currentTarget.style.color = 'var(--color-error)'; }}
                        onMouseLeave={(e) => { e.currentTarget.style.opacity = '0'; e.currentTarget.style.color = 'var(--color-text-tertiary)'; }}
                      >
                        {isDeleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
                      </button>
                    )}
                  </div>
                );
              })
            )}
            {providerGroups.map((g) => (
              <div key={g.provider}>
                <div
                  className="flex items-center gap-2 px-4 pt-3 pb-1"
                  style={{ borderTop: '1px solid var(--color-border-subtle)' }}
                >
                  {g.provider === 'local' ? (
                    <Cpu size={13} style={{ color: 'var(--color-text-tertiary)' }} />
                  ) : (
                    <Cloud size={13} style={{ color: 'var(--color-text-tertiary)' }} />
                  )}
                  <span
                    className="text-[11px] font-medium"
                    style={{
                      color: g.keySet
                        ? 'var(--color-text)'
                        : 'var(--color-text-tertiary)',
                    }}
                  >
                    {g.label}
                  </span>
                  {!g.keySet && (
                    <span
                      className="text-[10px]"
                      style={{ color: 'var(--color-warning, #d97706)' }}
                    >
                      {tr("Missing key")} · {tr("Add it in Settings (AI and connection)")}
                    </span>
                  )}
                </div>
                {g.models.map((m) => {
                  const active = connState
                    ? isBrainPick(connState, g.provider, m.id)
                    : false;
                  return (
                    <div
                      key={m.id}
                      className="flex items-center gap-3 w-full px-4 py-2"
                      style={{ opacity: g.keySet ? 1 : 0.55 }}
                    >
                      <button
                        onClick={() => void handlePickBrain(g.provider, m.id)}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left cursor-pointer"
                        style={{ background: 'none', border: 'none', padding: 0 }}
                      >
                        <div className="flex-1 min-w-0">
                          <div
                            className="text-sm truncate"
                            style={{
                              color: active
                                ? 'var(--color-accent)'
                                : 'var(--color-text)',
                              fontWeight: active ? 500 : 400,
                            }}
                          >
                            {m.name && m.name !== m.id ? m.name : m.id}
                          </div>
                          {m.name && m.name !== m.id && (
                            <div
                              className="text-[10px] truncate"
                              style={{ color: 'var(--color-text-tertiary)' }}
                            >
                              {m.id}
                            </div>
                          )}
                        </div>
                        <ModelPriceTag
                          connectionProvider={g.provider}
                          modelId={m.id}
                          info={{
                            free: m.free,
                            priceLabel: m.price_label || null,
                          }}
                        />
                        {active && (
                          <span
                            className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0"
                            style={{
                              background: 'var(--color-accent-subtle)',
                              color: 'var(--color-accent)',
                            }}
                          >
                            {tr('Default brain')}
                          </span>
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
            </>
          ) : tab === 'catalogue' ? (
            <>
              {(filtered as typeof CATALOGUE_MODELS).map((model) => {
                const isPulling = pulling === model.id;
                const justInstalled = pullSuccess === model.id;
                return (
                  <div key={model.id} className="flex items-center gap-3 w-full px-4 py-2.5">
                    <Download size={16} style={{ color: 'var(--color-text-tertiary)' }} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm truncate" style={{ color: 'var(--color-text)' }}>{model.id}</div>
                      <div className="text-[11px]" style={{ color: 'var(--color-text-tertiary)' }}>{model.desc} {tr("&middot;")} {model.size}</div>
                    </div>
                    <button
                      onClick={() => handlePull(model.id)}
                      disabled={isPulling || !!pulling}
                      className="flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium cursor-pointer"
                      style={{
                        background: justInstalled ? 'var(--color-accent-subtle)' : 'var(--color-accent)',
                        color: justInstalled ? 'var(--color-accent)' : 'var(--color-on-accent)',
                        opacity: (isPulling || (pulling && !isPulling)) ? 0.5 : 1,
                      }}
                    >
                      {isPulling ? <><Loader2 size={12} className="animate-spin" /> {tr("Downloading...")}</> :
                       justInstalled ? <><Check size={12} /> {tr("Installed")}</> :
                       <><Download size={12} /> {tr("Download")}</>}
                    </button>
                  </div>
                );
              })}
              <div className="px-4 py-3 mt-1" style={{ borderTop: '1px solid var(--color-border)' }}>
                <div className="text-[11px] mb-2" style={{ color: 'var(--color-text-tertiary)' }}>{tr("Or enter any Ollama model name:")}</div>
                <div className="flex gap-2">
                  <input
                    type="text" value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleCustomPull(); } }}
                    placeholder={tr("e.g. codellama:7b")}
                    className="flex-1 text-sm px-3 py-1.5 rounded-lg outline-none"
                    style={{ background: 'var(--color-bg-secondary)', color: 'var(--color-text)', border: '1px solid var(--color-border)' }}
                  />
                  <button
                    onClick={handleCustomPull} disabled={!customModel.trim() || !!pulling}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer"
                    style={{ background: 'var(--color-accent)', color: 'var(--color-on-accent)', opacity: (!customModel.trim() || pulling) ? 0.5 : 1 }}
                  >
                    <Download size={12} /> {tr("Pull")}
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* ── Cloud Models tab ── */
            <div className="px-4 py-2">
              <div className="text-[11px] mb-3" style={{ color: 'var(--color-text-tertiary)' }}>
                {tr("Add your API keys to use cloud models. Keys are saved in Ultron's settings on this PC.")}
              </div>
              {defaultNote && (
                <div className="text-[11px] mb-3 flex items-center gap-1.5" style={{ color: 'var(--color-success)' }}>
                  <Check size={12} /> {defaultNote}
                </div>
              )}

              {CLOUD_PROVIDERS.map((provider) => {
                const key = apiKeys[provider.envKey] || '';
                const entry = keyEntryOf(provider);
                const hasSavedKey = !!entry?.key_set;
                const hasKey = hasSavedKey || !!key.trim();
                const isVisible = showKeys[provider.envKey];
                const isSaving = savingKey === provider.envKey;
                const conn = connProviderOf(provider);
                const check = keyChecks[provider.envKey];
                const status = !hasSavedKey && !key.trim()
                  ? { dot: 'var(--color-text-tertiary)', label: tr('No key yet') }
                  : check?.state === 'testing'
                    ? { dot: 'var(--color-text-tertiary)', label: tr('Checking...') }
                    : check?.state === 'online'
                      ? { dot: 'var(--color-success)', label: tr('Online') }
                      : check?.state === 'refused'
                        ? { dot: 'var(--color-error)', label: tr('Key not working') }
                        : check?.state === 'unknown'
                          ? { dot: 'var(--color-warning, #d97706)', label: tr('Could not verify') }
                          : { dot: 'var(--color-success)', label: `${tr('Saved')}: ${entry?.key_masked ?? ''}` };

                return (
                  <div key={provider.name} className="mb-4">
                    <div className="flex items-center gap-2 mb-2">
                      <Cloud size={14} style={{ color: hasKey ? 'var(--color-success)' : 'var(--color-text-tertiary)' }} />
                      <span className="text-xs font-medium" style={{ color: 'var(--color-text)' }}>{provider.name}</span>
                      <span className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--color-text-tertiary)' }}>
                        <span className="inline-block w-1.5 h-1.5 rounded-full" style={{ background: status.dot }} />
                        {status.label}
                      </span>
                    </div>

                    {/* API key input: plain typing and pasting, eye to check it */}
                    <div className="flex gap-1.5 mb-2">
                      <div className="flex-1 flex items-center rounded-lg" style={{ background: 'var(--color-bg-secondary)', border: '1px solid var(--color-border)' }}>
                        <Key size={12} className="ml-2.5 shrink-0" style={{ color: 'var(--color-text-tertiary)' }} />
                        <input
                          type={isVisible ? 'text' : 'password'}
                          value={key}
                          onChange={(e) => setApiKeys((prev) => ({ ...prev, [provider.envKey]: e.target.value }))}
                          onBlur={() => handleKeyBlur(provider)}
                          placeholder={hasSavedKey ? `${tr('Saved')}: ${entry?.key_masked ?? ''}` : provider.envKey}
                          disabled={isSaving}
                          className="flex-1 text-xs px-2 py-1.5 bg-transparent outline-none font-mono"
                          style={{ color: 'var(--color-text)' }}
                        />
                        <button
                          onClick={() => setShowKeys((prev) => ({ ...prev, [provider.envKey]: !prev[provider.envKey] }))}
                          className="px-2 cursor-pointer" style={{ color: 'var(--color-text-tertiary)' }}
                          aria-label={isVisible ? tr('Hide the key') : tr('Show the key')}
                        >
                          {isVisible ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                      </div>
                      <button
                        onClick={() => void handleTestKey(provider)}
                        disabled={isSaving || check?.state === 'testing' || !hasKey}
                        className="px-2 py-1 rounded-lg text-[10px] cursor-pointer"
                        style={{ color: 'var(--color-text)', border: '1px solid var(--color-border)', opacity: (isSaving || check?.state === 'testing' || !hasKey) ? 0.5 : 1 }}
                      >
                        {check?.state === 'testing' ? tr('Checking...') : tr('Test')}
                      </button>
                      {hasSavedKey && (
                        <button
                          onClick={() => handleSaveKey(provider, '')}
                          disabled={isSaving}
                          className="px-2 py-1 rounded-lg text-[10px] cursor-pointer"
                          style={{ color: 'var(--color-error)', border: '1px solid var(--color-error)', opacity: isSaving ? 0.5 : 1 }}
                        >
                          {isSaving ? tr('Saving') : tr('Remove')}
                        </button>
                      )}
                    </div>
                    {check && check.state !== 'testing' && (
                      <div
                        className="text-[10px] mb-2"
                        style={{
                          color: check.state === 'online'
                            ? 'var(--color-success)'
                            : check.state === 'refused'
                              ? 'var(--color-error)'
                              : 'var(--color-text-tertiary)',
                        }}
                      >
                        {tr(check.detail)}
                      </div>
                    )}

                    {/* Models for this provider (only show if key is set) */}
                    {hasKey && (
                      <div className="ml-5 flex flex-col gap-1">
                        {provider.models.map((model) => {
                          const isActive = model.id === selectedModel;
                          const facing = conn ? providerFacingModelId(conn, model.id) : model.id;
                          const isDefault = !!conn && connState?.provider === conn && connState?.brain_model === facing;
                          return (
                            <div
                              key={model.id}
                              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg transition-colors"
                              style={{ background: isActive ? 'var(--color-accent-subtle)' : 'transparent' }}
                              onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = 'var(--color-bg-secondary)'; }}
                              onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
                            >
                              <button
                                onClick={() => handleSelect(model.id, undefined, conn ?? ATLAS_PROVIDER)}
                                className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                                style={{ background: 'none', border: 'none', padding: 0 }}
                              >
                                <Cloud size={12} style={{ color: isActive ? 'var(--color-accent)' : 'var(--color-text-tertiary)' }} />
                                <span
                                  className="inline-block w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ background: check?.state === 'online' ? 'var(--color-success)' : 'var(--color-text-tertiary)', opacity: check?.state === 'online' ? 1 : 0.4 }}
                                  title={check?.state === 'online' ? tr('Online') : tr('Not verified')}
                                />
                                <div className="flex-1 min-w-0">
                                  <div className="text-xs truncate" style={{ color: isActive ? 'var(--color-accent)' : 'var(--color-text)', fontWeight: isActive ? 500 : 400 }}>
                                    {model.id}
                                  </div>
                                  <div className="text-[10px] truncate" style={{ color: 'var(--color-text-tertiary)' }}>
                                    {model.desc}
                                  </div>
                                </div>
                              </button>
                              {conn && (
                                <ModelPriceTag
                                  connectionProvider={conn}
                                  modelId={model.id}
                                  catalog={orCatalog}
                                />
                              )}
                              {isDefault && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: 'var(--color-accent-subtle)', color: 'var(--color-accent)' }}>
                                  {tr('Default brain')}
                                </span>
                              )}
                              {conn && !isDefault && (
                                <button
                                  onClick={() => void handleSetDefault(provider, model.id)}
                                  disabled={isSaving}
                                  className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0 cursor-pointer"
                                  style={{ color: 'var(--color-text-tertiary)', border: '1px solid var(--color-border)', opacity: isSaving ? 0.5 : 1 }}
                                >
                                  {tr('Set as default')}
                                </button>
                              )}
                              {isActive && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full shrink-0" style={{ background: 'var(--color-accent-subtle)', color: 'var(--color-accent)' }}>
                                  {tr('Active')}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center gap-4 px-4 py-2 text-[11px]"
          style={{ borderTop: '1px solid var(--color-border)', color: 'var(--color-text-tertiary)' }}
        >
          {tab === 'installed' ? (
            <>
              <span><kbd className="font-mono">↑↓</kbd> {tr("Navigate")}</span>
              <span><kbd className="font-mono">{tr("Enter")}</kbd> {tr("Select")}</span>
              <span><kbd className="font-mono">{tr("Esc")}</kbd> {tr("Close")}</span>
            </>
          ) : tab === 'catalogue' ? (
            <span>{tr("Models are downloaded from the Ollama registry")}</span>
          ) : (
            <span>{tr("API keys are stored locally and never sent to Ultron servers")}</span>
          )}
        </div>
      </div>
    </div>
  );
}
