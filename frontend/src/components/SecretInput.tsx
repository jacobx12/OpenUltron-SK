import { Eye, EyeOff } from 'lucide-react';
import { tr } from '../lib/ui';

/**
 * A secret text field with an eye that flips it between hidden and visible,
 * so what was pasted can be checked before it is saved. Pasting is never
 * intercepted — the input is a plain input; there is deliberately no
 * onPaste handler here or anywhere it is used.
 *
 * Controlled visibility: the parent owns the `visible` state, which keeps
 * the password/text switch a plain render decision (and testable).
 */
export function SecretInput({
  value,
  onChange,
  visible,
  onToggleVisible,
  placeholder,
  onBlur,
  disabled,
  className,
  style,
  mono,
}: {
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggleVisible: () => void;
  placeholder?: string;
  onBlur?: () => void;
  disabled?: boolean;
  className?: string;
  style?: React.CSSProperties;
  mono?: boolean;
}) {
  return (
    <>
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete="off"
        className={className}
        style={{ ...style, fontFamily: mono ? 'monospace' : undefined }}
      />
      <button
        type="button"
        onClick={onToggleVisible}
        className="px-1 cursor-pointer shrink-0"
        style={{ color: 'var(--color-text-tertiary)' }}
        aria-label={visible ? tr('Hide the key') : tr('Show the key')}
      >
        {visible ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </>
  );
}
