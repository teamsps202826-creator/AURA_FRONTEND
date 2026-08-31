/*
 * Foundation components (Design Spec §8.1).
 *
 * §8.4 composition rule: these own the token usage. Nothing above this layer
 * defines its own padding, radius, type size or color.
 */

import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../design-system/Icon';
import { cx, hue, initials } from '../../lib/format';

/* ---- Button -------------------------------------------------------------- */

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'text';
type ButtonSize = 'sm' | 'md' | 'lg';

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  full = false,
  icon,
  type = 'button',
  onClick,
  ...rest
}: {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  full?: boolean;
  icon?: IconName;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type={type}
      className={cx('btn', `btn-${variant}`, `btn-${size}`, full && 'btn-full', loading && 'is-loading')}
      // Duplicate submission is prevented at the control, not just the handler (§12).
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={onClick}
      {...rest}
    >
      {loading && <Spinner size={size === 'lg' ? 18 : 15} />}
      {icon && !loading && <Icon name={icon} size={size === 'sm' ? 16 : 18} />}
      <span>{children}</span>
    </button>
  );
}

export function IconButton({
  name,
  label,
  size = 'md',
  active = false,
  badge,
  ...rest
}: {
  name: IconName;
  /** Required — icon-only controls must have an accessible name (§15). */
  label: string;
  size?: 'sm' | 'md';
  active?: boolean;
  badge?: boolean;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cx('icon-btn', `icon-btn-${size}`, active && 'is-active')}
      aria-label={label}
      title={label}
      {...rest}
    >
      <Icon name={name} size={size === 'sm' ? 18 : 21} />
      {badge && <span className="icon-btn-dot" aria-hidden="true" />}
    </button>
  );
}

/* ---- Inputs -------------------------------------------------------------- */

let idSeq = 0;
const nextId = () => `f${++idSeq}`;

export function Field({
  label,
  hint,
  error,
  children,
  id,
}: {
  label: string;
  hint?: string;
  error?: string | null;
  children: (props: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode;
  id?: string;
}) {
  const fieldId = id ?? nextId();
  const hintId = hint ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  return (
    <div className="field">
      <label className="field-label t-label" htmlFor={fieldId}>
        {label}
      </label>
      {children({ id: fieldId, describedBy, invalid: Boolean(error) })}
      {hint && !error && (
        <p id={hintId} className="field-hint t-caption dim">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error t-caption" role="alert">
          <Icon name="warning" size={13} />
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({
  invalid,
  className,
  ...rest
}: { invalid?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cx('input', invalid && 'is-invalid', className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
}

export function TextArea({
  invalid,
  className,
  ...rest
}: {
  invalid?: boolean;
  /** React 19 passes refs to function components as a plain prop. */
  ref?: React.Ref<HTMLTextAreaElement>;
} & React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cx('input', 'textarea', invalid && 'is-invalid', className)}
      aria-invalid={invalid || undefined}
      {...rest}
    />
  );
}

export function Switch({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <label className="switch-row">
      <span className="switch-copy">
        <span className="t-label">{label}</span>
        {description && <span className="t-caption dim">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={cx('switch', checked && 'is-on')}
        onClick={() => onChange(!checked)}
      >
        <span className="switch-thumb" />
      </button>
    </label>
  );
}

/* ---- Display primitives -------------------------------------------------- */

export function Avatar({
  seed,
  name,
  size = 40,
  ring = false,
}: {
  seed: number;
  name: string;
  size?: number;
  ring?: boolean;
}) {
  const h = hue(seed);
  return (
    <span
      className={cx('avatar', ring && 'has-ring')}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * 0.38),
        background: `linear-gradient(140deg, hsl(${h} 70% 62%), hsl(${(h + 48) % 360} 72% 46%))`,
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

export function Chip({
  children,
  selected = false,
  onClick,
  as = 'button',
  count,
}: {
  children: ReactNode;
  selected?: boolean;
  onClick?: () => void;
  as?: 'button' | 'span';
  count?: number;
}) {
  const cls = cx('chip', selected && 'is-selected');
  if (as === 'span') return <span className={cls}>{children}</span>;
  return (
    <button type="button" className={cls} onClick={onClick} aria-pressed={selected}>
      {children}
      {count !== undefined && <span className="chip-count t-micro">{count}</span>}
    </button>
  );
}

export function Badge({
  children,
  tone = 'neutral',
  icon,
}: {
  children: ReactNode;
  tone?: 'neutral' | 'brand' | 'warm' | 'success' | 'warning' | 'danger';
  icon?: IconName;
}) {
  return (
    <span className={cx('badge', `badge-${tone}`, 't-micro')}>
      {icon && <Icon name={icon} size={11} strokeWidth={2.2} />}
      {children}
    </span>
  );
}

export function Divider({ spacing = 'md' }: { spacing?: 'sm' | 'md' | 'lg' }) {
  return <hr className={cx('divider', `divider-${spacing}`)} />;
}

export function Spinner({ size = 18, label }: { size?: number; label?: string }) {
  return (
    <span
      className="spinner"
      style={{ width: size, height: size }}
      role={label ? 'status' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

export function Skeleton({
  w = '100%',
  h = 14,
  radius = 'var(--radius-control)',
  className,
}: {
  w?: number | string;
  h?: number | string;
  radius?: string;
  className?: string;
}) {
  return (
    <span
      className={cx('skeleton', className)}
      style={{ width: w, height: h, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.min(100, Math.max(0, value)));
  return (
    <div
      className="progress"
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
    >
      <div className="progress-fill" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  // Hover is never the only channel (§12): the text is also the accessible title.
  return (
    <span className="tooltip-wrap" title={text}>
      {children}
      <span className="tooltip t-micro" role="tooltip">
        {text}
      </span>
    </span>
  );
}
