/*
 * Leaderboard (Design Spec §11.1) — CONDITIONAL SURFACE.
 *
 * Off by default, lazy-loaded so it never costs the core bundle (§24 "split
 * feature-heavy surfaces"). Design rules encoded here:
 *  - the viewer's own position is shown separately, so nobody scans the list
 *  - no shame language outside the top ranks
 *  - categories are emphasised alongside raw score
 *  - an explicit escape hatch: the feature can be turned off from this screen
 */

import { useState } from 'react';
import { CURRENT_USER_ID, getLeaderboard } from '../../api/client';
import { Link } from '../router';
import { useAsync } from '../../lib/hooks';
import { compact, cx } from '../../lib/format';
import { setFlag } from '../../state/session';
import { Icon } from '../../design-system/Icon';
import { Avatar, Badge, Button, Chip, Skeleton } from '../../components/foundation';
import { ErrorState } from '../../components/feedback';
import { TopAppBar } from '../../components/navigation';

// The three windows the ledger is actually aggregated over. A "monthly" chip used
// to sit here; showing a period the API cannot compute would just render weekly
// numbers under the wrong label.
const PERIODS = ['daily', 'weekly', 'all-time'] as const;
type Period = (typeof PERIODS)[number];

export default function Leaderboard() {
  const [period, setPeriod] = useState<Period>('weekly');
  const req = useAsync(() => getLeaderboard(period), [period]);

  const mine = req.data?.find((e) => e.user.id === CURRENT_USER_ID);

  return (
    <>
      <TopAppBar back title={<span className="t-h3">Top contributors</span>}>
        <div className="chip-row chip-row-scroll">
          {PERIODS.map((p) => (
            <Chip key={p} selected={period === p} onClick={() => setPeriod(p)}>
              {p === 'all-time' ? 'All time' : p[0].toUpperCase() + p.slice(1)}
            </Chip>
          ))}
        </div>
      </TopAppBar>

      <div className="leaderboard">
        <p className="t-caption muted board-note">
          This is a discovery surface, not a requirement. Everything in Aura works whether or not you
          ever look at it.
        </p>

        {req.status === 'loading' && (
          <ul className="board-list" aria-hidden="true">
            {[0, 1, 2, 3, 4].map((i) => (
              <li key={i} className="board-row">
                <Skeleton w={24} h={14} />
                <Skeleton w={44} h={44} radius="50%" />
                <div className="skeleton-lines" style={{ flex: 1 }}>
                  <Skeleton h={12} w="45%" />
                  <Skeleton h={10} w="30%" />
                </div>
              </li>
            ))}
          </ul>
        )}

        {req.status === 'error' && <ErrorState message={req.error ?? ''} onRetry={req.reload} />}

        {req.data && (
          <>
            {/* The viewer's own row, pinned (§11.1). */}
            {mine && (
              <section className="card board-mine">
                <span className="t-label dim">Your position</span>
                <div className="board-row is-mine">
                  <span className="board-rank t-label">#{mine.rank}</span>
                  <Avatar seed={mine.user.avatarSeed} name={mine.user.displayName} size={44} ring />
                  <div className="board-copy">
                    <span className="t-label">{mine.user.displayName}</span>
                    <span className="t-caption dim">{mine.category}</span>
                  </div>
                  <span className="board-aura t-label">{compact(mine.aura)}</span>
                </div>
                <p className="t-caption muted">
                  Keep contributing where it's useful — position follows from that, not the other way
                  round.
                </p>
              </section>
            )}

            <ul className="board-list">
              {req.data.map((entry) => (
                <li key={entry.user.id}>
                  <Link
                    to={`/profile/${entry.user.id}`}
                    className={cx('board-row', entry.user.id === CURRENT_USER_ID && 'is-mine')}
                  >
                    <span className={cx('board-rank', 't-label', entry.rank <= 3 && 'is-top')}>
                      {entry.rank <= 3 ? ['🥇', '🥈', '🥉'][entry.rank - 1] : `#${entry.rank}`}
                    </span>
                    <Avatar seed={entry.user.avatarSeed} name={entry.user.displayName} size={44} />
                    <div className="board-copy">
                      <span className="t-label">{entry.user.displayName}</span>
                      <Badge tone={entry.rank <= 3 ? 'warm' : 'neutral'}>{entry.category}</Badge>
                    </div>
                    <span className="board-aura t-label">{compact(entry.aura)}</span>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="card board-optout">
              <Icon name="sliders" size={18} />
              <div>
                <p className="t-label">Not into rankings?</p>
                <p className="t-caption muted">Turn this off and it disappears from navigation.</p>
              </div>
              <Button variant="secondary" size="sm" onClick={() => setFlag('leaderboard', false)}>
                Hide leaderboard
              </Button>
            </div>
          </>
        )}
      </div>
    </>
  );
}
