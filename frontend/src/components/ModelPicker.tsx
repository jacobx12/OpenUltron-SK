import { useState } from 'react';
import { tr } from '../lib/ui';
import type { ConnectionModel } from '../lib/api';
import { CUSTOM_MODEL_OPTION, pickerModels } from '../lib/cloudModels';

/**
 * The brain-model picker: the chosen provider's real models in a dropdown
 * (name, id, a Free badge and the catalog price where known), with the
 * current value kept even when the catalog does not list it, and a
 * "Custom model…" entry that opens the plain text field. When no catalog
 * could be had at all (source "none", or still loading), the plain text
 * field is what renders — typing a model by hand never goes away.
 */

const inputCls = 'text-sm px-3 py-1.5 rounded-lg outline-none w-56';
const inputStyle = {
  background: 'var(--color-bg-secondary)',
  color: 'var(--color-text)',
  border: '1px solid var(--color-border)',
} as const;

function optionLabel(m: ConnectionModel): string {
  const head = m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id;
  return (
    head +
    (m.free ? ` · ${tr('Free')}` : '') +
    (m.price_label ? ` · ${m.price_label}` : '')
  );
}

export function ModelPicker({
  models,
  source,
  value,
  onChange,
  placeholder,
}: {
  models: ConnectionModel[] | null;
  source: 'live' | 'known' | 'none';
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [custom, setCustom] = useState(false);
  const usable = models !== null && source !== 'none' && models.length > 0;

  if (!usable || custom) {
    return (
      <span className="flex items-center gap-2">
        <input
          type="text"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || ''}
          className={inputCls}
          style={inputStyle}
          aria-label={tr('Model')}
        />
        {usable && (
          <button
            onClick={() => setCustom(false)}
            className="text-xs px-2 py-1.5 rounded-lg outline-none cursor-pointer"
            style={{
              background: 'var(--color-bg-tertiary)',
              color: 'var(--color-text)',
              border: '1px solid var(--color-border)',
            }}
          >
            {tr('Choose from the list')}
          </button>
        )}
      </span>
    );
  }

  const options = pickerModels(models, value);
  return (
    <select
      value={value}
      onChange={(e) => {
        if (e.target.value === CUSTOM_MODEL_OPTION) {
          setCustom(true);
        } else {
          onChange(e.target.value);
        }
      }}
      className={inputCls}
      style={inputStyle}
      aria-label={tr('Model')}
    >
      {value === '' && <option value="">{tr('Default')}</option>}
      {options.map((m) => (
        <option key={m.id} value={m.id}>
          {optionLabel(m)}
        </option>
      ))}
      <option value={CUSTOM_MODEL_OPTION}>{tr('Custom model…')}</option>
    </select>
  );
}
