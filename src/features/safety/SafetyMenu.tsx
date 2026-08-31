/*
 * Safety & Trust UX (Design Spec §22).
 *
 * Report and Block live in the content's own overflow menu, so a user never has
 * to leave the context to find them (§3 "Safety Is Normal"). Copy stays neutral,
 * confirmation explains the user-facing effect, and no backend enforcement or
 * moderation-outcome detail is exposed.
 */

import { useEffect, useRef, useState } from 'react';
import { blockUser, report, type AuraTarget } from '../../api/client';
import { track } from '../../analytics/analytics';
import { useSubmit } from '../../lib/hooks';
import { Icon, type IconName } from '../../design-system/Icon';
import { Button, TextArea } from '../../components/foundation';
import { ConfirmDialog, InlineError, Sheet, toast } from '../../components/feedback';
import { cx } from '../../lib/format';

const REASONS = [
  'Harassment or bullying',
  'Hate or discrimination',
  'Spam or scam',
  'Nudity or sexual content',
  'Violence or self-harm',
  'Misinformation',
  'Something else',
];

export interface MenuAction {
  label: string;
  icon: IconName;
  danger?: boolean;
  run: () => void;
}

/** Overflow menu — closes on Escape, outside click and blur. */
export function OverflowMenu({ actions, label = 'More actions' }: { actions: MenuAction[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className="icon-btn icon-btn-sm"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <Icon name="more" size={18} />
      </button>
      {open && (
        <div className="menu" role="menu">
          {actions.map((a) => (
            <button
              key={a.label}
              type="button"
              role="menuitem"
              className={cx('menu-item', a.danger && 'is-danger')}
              onClick={() => {
                setOpen(false);
                a.run();
              }}
            >
              <Icon name={a.icon} size={16} />
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ReportSheet({
  open,
  target,
  onClose,
}: {
  open: boolean;
  target: AuraTarget | null;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const submit = useSubmit(report);

  useEffect(() => {
    if (open) {
      setReason(null);
      setDetails('');
    }
  }, [open]);

  if (!target) return null;

  const send = async () => {
    if (!reason) return;
    const res = await submit.run(target, reason, details);
    if (!res) return;
    track('report_created', { targetType: target.type, reason });
    onClose();
    // No promise of a specific moderation outcome (§22.3).
    toast('Thanks — this has been sent to our review team.', { tone: 'success' });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Report this content"
      description="Reports are private. The account won't be told who reported them."
      footer={
        <div className="row-end">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!reason} loading={submit.pending} onClick={send}>
            Submit report
          </Button>
        </div>
      }
    >
      <fieldset className="report-reasons">
        <legend className="t-label">What's happening?</legend>
        {REASONS.map((r) => (
          <label key={r} className={cx('radio-row', reason === r && 'is-selected')}>
            <input
              type="radio"
              name="report-reason"
              value={r}
              checked={reason === r}
              onChange={() => setReason(r)}
            />
            <span className="t-body-lg">{r}</span>
          </label>
        ))}
      </fieldset>

      <label className="field">
        <span className="field-label t-label">Anything else? (optional)</span>
        <TextArea
          rows={3}
          value={details}
          maxLength={500}
          placeholder="Add context that would help a reviewer."
          onChange={(e) => setDetails(e.target.value)}
        />
      </label>

      {submit.error && <InlineError message={submit.error} onRetry={send} />}
    </Sheet>
  );
}

export function BlockDialog({
  open,
  userId,
  username,
  onClose,
  onBlocked,
}: {
  open: boolean;
  userId: string | null;
  username: string;
  onClose: () => void;
  onBlocked: () => void;
}) {
  const submit = useSubmit(blockUser);

  const confirm = async () => {
    if (!userId) return;
    const res = await submit.run(userId);
    if (!res) return;
    track('moderation_action', { action: 'block' });
    onClose();
    onBlocked();
    toast(`You blocked @${username}.`, { tone: 'success' });
  };

  return (
    <ConfirmDialog
      open={open}
      title={`Block @${username}?`}
      body={`They won't be able to see your posts, comment on them or give you Aura. You won't see their content. You can undo this in Settings.`}
      confirmLabel="Block account"
      pending={submit.pending}
      onConfirm={confirm}
      onCancel={onClose}
    />
  );
}

/** Moderation states surfaced to the viewer (§22.3) — never the internal score. */
export function ModerationNotice({ state }: { state: 'pending' | 'restricted' | 'removed' }) {
  const copy = {
    pending: { icon: 'clock' as const, text: 'Processing — this may take a moment before everyone can see it.' },
    restricted: { icon: 'warning' as const, text: 'This content has limited visibility under our guidelines.' },
    removed: { icon: 'block' as const, text: 'This content is no longer available.' },
  }[state];

  return (
    <p className={cx('moderation-note', 't-caption', `is-${state}`)}>
      <Icon name={copy.icon} size={14} />
      {copy.text}
    </p>
  );
}
