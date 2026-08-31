/*
 * Settings + prototype control panel.
 *
 * Beyond normal settings, this exposes the Open Product Decisions from §28 as
 * live switches (UI-003 theme, UI-004 budget, UI-005/006/007/008 flags) and the
 * §21 analytics stream, so reviewers can exercise the states the spec requires
 * without editing code.
 */

import { useEffect, useState, useSyncExternalStore } from 'react';
import { failure, logout } from '../../api/client';
import { getEvents, subscribeEvents } from '../../analytics/analytics';
import { session, setFlag, toggleTheme } from '../../state/session';
import { cx } from '../../lib/format';
import { Icon } from '../../design-system/Icon';
import { Button, Divider, Switch } from '../../components/foundation';
import { toast } from '../../components/feedback';
import { TopAppBar } from '../../components/navigation';
import { DUMMY_API, reseedDummyWorld } from '../../api/dummy';
import { clearSession } from '../../api/tokens';

export default function Settings() {
  const state = session.useSelector((s) => s);
  const [errorRate, setErrorRate] = useState(failure.rate);
  const events = useSyncExternalStore(subscribeEvents, getEvents, getEvents);

  useEffect(() => {
    failure.rate = errorRate;
  }, [errorRate]);

  useEffect(() => {
    failure.offline = state.offline;
  }, [state.offline]);

  return (
    <>
      <TopAppBar title={<span className="t-h3">Settings</span>} />

      <div className="settings">
        <section className="card settings-group">
          <h2 className="t-h3">Appearance</h2>
          <Switch
            label="Dark theme"
            description="UI-003 — whether dark ships at launch is still an open decision."
            checked={state.theme === 'dark'}
            onChange={toggleTheme}
          />
          <Switch
            label="Reduce motion"
            description="Forces the static equivalent of every animation, on top of your OS setting."
            checked={state.reducedMotionOverride}
            onChange={(v) => session.set({ reducedMotionOverride: v })}
          />
        </section>

        <section className="card settings-group">
          <h2 className="t-h3">Aura</h2>
          <Switch
            label="Show a daily Aura budget"
            description="UI-004 — the source keeps the budget configurable, so it is not hardcoded."
            checked={state.flags.auraBudget}
            onChange={(v) => setFlag('auraBudget', v)}
          />
          {state.flags.auraBudget && (
            <label className="range-row">
              <span className="t-label">
                Daily budget: {state.auraBudgetTotal} Aura
              </span>
              <input
                type="range"
                min={10}
                max={200}
                step={10}
                value={state.auraBudgetTotal}
                onChange={(e) => {
                  const total = Number(e.target.value);
                  session.set({ auraBudgetTotal: total, auraBudgetLeft: total });
                }}
              />
            </label>
          )}
          <Switch
            label="Confirm before sending Aura"
            description="§10.7 allows a configured confirmation step for the low-risk flow."
            checked={state.flags.auraConfirmation}
            onChange={(v) => setFlag('auraConfirmation', v)}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              session.set({ auraBudgetLeft: state.auraBudgetTotal });
              toast('Daily Aura refilled.');
            }}
          >
            Refill today's Aura
          </Button>
        </section>

        <section className="card settings-group">
          <div className="settings-head">
            <h2 className="t-h3">Feature flags</h2>
            <p className="t-caption muted">
              §11 and §27 keep these off unless a product decision turns them on.
            </p>
          </div>
          <Switch
            label="Rising"
            description="UI-006 — discovery surface for contributors gaining momentum."
            checked={state.flags.rising}
            onChange={(v) => setFlag('rising', v)}
          />
          <Switch
            label="Top comments"
            description="UI-006 — comments shown as standalone contributions in Explore."
            checked={state.flags.topComments}
            onChange={(v) => setFlag('topComments', v)}
          />
          <Switch
            label="Leaderboard"
            description="UI-007 — conditional, subordinate to the core loop. Adds a lazy-loaded route."
            checked={state.flags.leaderboard}
            onChange={(v) => setFlag('leaderboard', v)}
          />
          <Switch
            label="Aura Battle"
            description="UI-008 — Phase 3 social game. Not built; the flag exists so nothing assumes it."
            checked={state.flags.auraBattle}
            onChange={(v) => {
              setFlag('auraBattle', v);
              if (v) toast('Aura Battle is a Phase 3 surface — intentionally not built here.');
            }}
          />
          <Switch
            label="Composer polls"
            description="§10.5 — beyond MVP text/image/video scope, so it stays flagged."
            checked={state.flags.composerPolls}
            onChange={(v) => setFlag('composerPolls', v)}
          />
          <Switch
            label="Save & share on posts"
            description="§10.3 — only if enabled by product scope."
            checked={state.flags.saveAndShare}
            onChange={(v) => setFlag('saveAndShare', v)}
          />
        </section>

        {DUMMY_API && (
          <section className="card settings-group">
            <div className="settings-head">
              <h2 className="t-h3">Demo data</h2>
              <p className="t-caption muted">
                This build has no server. A seeded world — people, posts, comments and an Aura
                ledger — lives in this browser, and everything you post or give is written back to
                it. Nothing leaves the tab.
              </p>
            </div>
            <Divider spacing="sm" />
            <Button
              variant="ghost"
              onClick={() => {
                // Reseeding invalidates any account created since, so the session goes
                // with it rather than pointing at a user that no longer exists.
                void reseedDummyWorld().then(() => {
                  clearSession();
                  location.reload();
                });
              }}
            >
              Reset demo data
            </Button>
          </section>
        )}

        <section className="card settings-group">
          <div className="settings-head">
            <h2 className="t-h3">Test the unhappy paths</h2>
            <p className="t-caption muted">
              §26 requires every failed action to have a recoverable error state. Break the API and go
              try one.
            </p>
          </div>
          <Switch
            label="Offline mode"
            description="Shows the persistent offline banner and fails every request."
            checked={state.offline}
            onChange={(v) => session.set({ offline: v })}
          />
          <label className="range-row">
            <span className="t-label">Random failure rate: {Math.round(errorRate * 100)}%</span>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={errorRate * 100}
              onChange={(e) => setErrorRate(Number(e.target.value) / 100)}
            />
          </label>
        </section>

        <section className="card settings-group">
          <div className="settings-head">
            <h2 className="t-h3">Analytics stream</h2>
            <p className="t-caption muted">Live §21 events from what you just did.</p>
          </div>
          {events.length === 0 ? (
            <p className="t-body muted">Nothing yet — interact with the feed and come back.</p>
          ) : (
            <ol className="event-log">
              {events.slice(0, 14).map((e, i) => (
                <li key={`${e.at}-${i}`} className="event-row">
                  <code className="t-micro event-name">{e.event}</code>
                  <span className="t-micro dim event-props">
                    {Object.entries(e.props)
                      .map(([k, v]) => `${k}=${String(v)}`)
                      .join(' ') || '—'}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <section className="card settings-group">
          <h2 className="t-h3">Account</h2>
          <Divider spacing="sm" />
          <button
            type="button"
            className={cx('settings-link', 'is-danger')}
            onClick={async () => {
              // Revokes the session server-side as well as locally, so "log out"
              // means the refresh token stops working, not just that this tab forgot it.
              await logout();
              session.set({ authed: false, booting: false });
              window.location.hash = '/';
            }}
          >
            <Icon name="block" size={17} />
            <span className="t-body-lg">Log out</span>
          </button>
          <p className="t-micro dim">
            Aura · Design Spec 06 v1.0 · AURA-UI-001. Connected to the Aura backend
            (AURA-API-001 v1).
          </p>
        </section>
      </div>
    </>
  );
}
