/*
 * Give Aura — the product's signature interaction (Design Spec §10.7, §13.2).
 *
 * Rules encoded here:
 *  - exactly three amounts: +1 / +5 / +10
 *  - selection is never colour-only; the selected chip also changes shape/label (§15)
 *  - confirmation step only when the flag says so (§10.7 "where configured")
 *  - remaining budget is shown subtly and is not the emotional focus (§10.7)
 *  - success is a <500ms celebration that does not cover the content (§13.2)
 *  - abuse rejections never explain the detection signal (§10.7)
 */

import { useEffect, useState } from 'react';
import { giveAura, type AuraTarget } from '../../api/client';
import { track } from '../../analytics/analytics';
import { canAfford, session, spendBudget } from '../../state/session';
import { useSubmit } from '../../lib/hooks';
import { cx } from '../../lib/format';
import { Icon } from '../../design-system/Icon';
import { Button, ProgressBar } from '../../components/foundation';
import { InlineError, Sheet, toast } from '../../components/feedback';

export const AURA_AMOUNTS = [1, 5, 10] as const;
export type AuraAmount = (typeof AURA_AMOUNTS)[number];

const REACTIONS = ['🔥 fire', '🧠 taught me', '💚 kind', '👏 respect'] as const;

export function AuraPicker({
  open,
  target,
  authorName,
  onClose,
  onAwarded,
}: {
  open: boolean;
  target: AuraTarget | null;
  authorName: string;
  onClose: () => void;
  onAwarded: (result: { aura: number; myAura: number; amount: number }) => void;
}) {
  const [amount, setAmount] = useState<AuraAmount>(5);
  const [reaction, setReaction] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { flags, auraBudgetLeft, auraBudgetTotal } = session.useSelector((s) => ({
    flags: s.flags,
    auraBudgetLeft: s.auraBudgetLeft,
    auraBudgetTotal: s.auraBudgetTotal,
  }));

  const submit = useSubmit(giveAura);

  useEffect(() => {
    if (open && target) {
      setAmount(5);
      setReaction(null);
      setConfirming(false);
      track('aura_picker_opened', { targetType: target.type, targetId: target.id });
    }
  }, [open, target]);

  if (!target) return null;

  const affordable = canAfford(amount);

  const send = async () => {
    if (flags.auraConfirmation && !confirming) {
      setConfirming(true);
      return;
    }
    const result = await submit.run(target, amount);
    if (!result) return;
    if (flags.auraBudget) spendBudget(amount);
    track('aura_awarded', { targetType: target.type, targetId: target.id, amount, reaction });
    onAwarded({ ...result, amount });
    onClose();
    toast('Nice. You just appreciated this contribution.', { tone: 'success' });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Appreciate this?"
      description={`Send Aura to ${authorName}. Aura is always positive — there's no downvote.`}
      size="sm"
      footer={
        <div className="aura-foot">
          {flags.auraBudget && (
            <div className="budget">
              <div className="budget-line">
                <span className="t-micro dim">Today's Aura</span>
                <span className="t-micro dim">
                  {auraBudgetLeft} / {auraBudgetTotal}
                </span>
              </div>
              <ProgressBar
                value={(auraBudgetLeft / auraBudgetTotal) * 100}
                label={`${auraBudgetLeft} Aura left today out of ${auraBudgetTotal}`}
              />
            </div>
          )}
          <Button
            full
            size="lg"
            loading={submit.pending}
            disabled={!affordable}
            onClick={send}
          >
            {confirming ? `Confirm +${amount} Aura` : 'Send Aura'}
          </Button>
        </div>
      }
    >
      <div className="aura-amounts" role="radiogroup" aria-label="Aura amount">
        {AURA_AMOUNTS.map((value) => {
          const selected = amount === value;
          const tooExpensive = !canAfford(value);
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={tooExpensive}
              className={cx('aura-amount', selected && 'is-selected')}
              onClick={() => {
                setAmount(value);
                setConfirming(false);
                track('aura_selected', { amount: value, targetType: target.type });
              }}
            >
              <span className="aura-amount-value">+{value}</span>
              {/* Text label, not just colour, carries the selected state (§15). */}
              <span className="aura-amount-state t-micro">
                {selected ? (
                  <>
                    <Icon name="check" size={11} strokeWidth={3} /> Selected
                  </>
                ) : tooExpensive ? (
                  'Not enough'
                ) : (
                  'Tap to pick'
                )}
              </span>
            </button>
          );
        })}
      </div>

      <fieldset className="aura-reactions">
        <legend className="t-label">Add a reaction (optional)</legend>
        <div className="chip-row">
          {REACTIONS.map((r) => (
            <button
              key={r}
              type="button"
              className={cx('chip', reaction === r && 'is-selected')}
              aria-pressed={reaction === r}
              onClick={() => setReaction((prev) => (prev === r ? null : r))}
            >
              {r}
            </button>
          ))}
        </div>
      </fieldset>

      {!affordable && (
        <p className="t-caption dim aura-note">
          You've used today's Aura. It refills tomorrow — comments still count.
        </p>
      )}
      {confirming && !submit.error && (
        <p className="t-caption aura-confirm" role="status">
          Sending +{amount} Aura to {authorName}. Tap confirm to finish.
        </p>
      )}
      {submit.error && <InlineError message={submit.error} onRetry={send} />}
    </Sheet>
  );
}

/**
 * The Aura control as it appears on a post or comment.
 * The success burst is transform/opacity only — GPU-friendly, per §24.
 */
export function AuraButton({
  aura,
  myAura,
  onOpen,
  size = 'md',
  disabled = false,
  disabledReason,
}: {
  aura: number;
  myAura: number;
  onOpen: () => void;
  size?: 'sm' | 'md';
  disabled?: boolean;
  disabledReason?: string;
}) {
  const [burst, setBurst] = useState(false);
  const given = myAura > 0;

  useEffect(() => {
    if (!given) return;
    setBurst(true);
    const t = setTimeout(() => setBurst(false), 480);
    return () => clearTimeout(t);
  }, [myAura, given]);

  return (
    <button
      type="button"
      className={cx('aura-btn', `aura-btn-${size}`, given && 'has-given', burst && 'is-bursting')}
      onClick={onOpen}
      disabled={disabled}
      title={disabled ? disabledReason : undefined}
      aria-label={
        disabled
          ? disabledReason ?? 'Aura unavailable'
          : given
            ? `${aura} Aura. You gave ${myAura}. Give more Aura.`
            : `${aura} Aura. Give Aura.`
      }
    >
      <span className="aura-btn-icon">
        <Icon name={given ? 'aura-fill' : 'aura'} size={size === 'sm' ? 15 : 18} />
        {burst && <span className="aura-ring" aria-hidden="true" />}
      </span>
      <span className="aura-btn-count t-label">{aura}</span>
      {given && <span className="aura-btn-mine t-micro">+{myAura}</span>}
    </button>
  );
}
