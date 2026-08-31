/*
 * System / feedback components (Design Spec §8.3, §12).
 * Toast, Sheet (bottom sheet on mobile → modal on desktop, per §16),
 * Confirmation, Empty, Error and Offline surfaces.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { Icon, type IconName } from '../../design-system/Icon';
import { useFocusTrap, useMediaQuery, useScrollLock } from '../../lib/hooks';
import { cx } from '../../lib/format';
import { Button } from '../foundation';

/* ---- Toast --------------------------------------------------------------- */

export interface ToastItem {
  id: number;
  message: string;
  tone: 'default' | 'success' | 'danger';
  action?: { label: string; run: () => void };
}

let toastSeq = 0;
const toastListeners = new Set<(t: ToastItem[]) => void>();
let toasts: ToastItem[] = [];

export function toast(
  message: string,
  opts: { tone?: ToastItem['tone']; action?: ToastItem['action']; ms?: number } = {},
) {
  const item: ToastItem = { id: ++toastSeq, message, tone: opts.tone ?? 'default', action: opts.action };
  toasts = [...toasts, item];
  toastListeners.forEach((l) => l(toasts));
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== item.id);
    toastListeners.forEach((l) => l(toasts));
  }, opts.ms ?? 3600);
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>(toasts);
  useEffect(() => {
    toastListeners.add(setItems);
    return () => void toastListeners.delete(setItems);
  }, []);

  return (
    // polite, not assertive: §15 warns against overwhelming screen readers.
    <div className="toast-host" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={cx('toast', `toast-${t.tone}`)}>
          {t.tone === 'success' && <Icon name="check" size={16} strokeWidth={2.4} />}
          {t.tone === 'danger' && <Icon name="warning" size={16} />}
          <span className="t-body">{t.message}</span>
          {t.action && (
            <button type="button" className="toast-action t-label" onClick={t.action.run}>
              {t.action.label}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---- Sheet / Modal ------------------------------------------------------- */

export function Sheet({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const isDesktop = useMediaQuery('(min-width: 720px)');
  const ref = useFocusTrap(open, onClose);
  useScrollLock(open);

  if (!open) return null;

  return (
    <div className="sheet-layer" role="presentation">
      <div className="scrim" onClick={onClose} aria-hidden="true" />
      <div
        ref={ref}
        className={cx('sheet', isDesktop ? 'sheet-modal' : 'sheet-bottom', `sheet-${size}`)}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        aria-describedby={description ? 'sheet-desc' : undefined}
      >
        {!isDesktop && <div className="sheet-grabber" aria-hidden="true" />}
        <header className="sheet-head">
          <div>
            <h2 id="sheet-title" className="t-h3">
              {title}
            </h2>
            {description && (
              <p id="sheet-desc" className="t-caption muted">
                {description}
              </p>
            )}
          </div>
          <button type="button" className="icon-btn icon-btn-sm" onClick={onClose} aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </header>
        <div className="sheet-body">{children}</div>
        {footer && <footer className="sheet-foot">{footer}</footer>}
      </div>
    </div>
  );
}

/** §12 + §26: destructive and safety actions confirm before they run. */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  tone = 'danger',
  pending = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Sheet
      open={open}
      onClose={onCancel}
      title={title}
      size="sm"
      footer={
        <div className="row-end">
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={pending} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <p className="t-body-lg muted">{body}</p>
    </Sheet>
  );
}

/* ---- States (§12) -------------------------------------------------------- */

export function EmptyState({
  icon = 'aura',
  title,
  body,
  action,
}: {
  icon?: IconName;
  title: string;
  body: string;
  action?: { label: string; run: () => void };
}) {
  return (
    <div className="state-block">
      <span className="state-glyph" aria-hidden="true">
        <Icon name={icon} size={26} />
      </span>
      <h3 className="t-h3">{title}</h3>
      <p className="t-body muted">{body}</p>
      {action && (
        <Button variant="secondary" onClick={action.run}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="state-block">
      <span className="state-glyph is-danger" aria-hidden="true">
        <Icon name="warning" size={26} />
      </span>
      <h3 className="t-h3">That didn't load</h3>
      <p className="t-body muted">{message}</p>
      <Button variant="secondary" icon="retry" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function OfflineBanner({ offline }: { offline: boolean }) {
  if (!offline) return null;
  return (
    // Persistent but unobtrusive, per §12.
    <div className="offline-banner t-caption" role="status">
      <Icon name="offline" size={15} />
      You're offline. We'll retry when you're back.
    </div>
  );
}

export function InlineError({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="inline-error t-caption" role="alert">
      <Icon name="warning" size={14} />
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="link-btn t-label" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}
