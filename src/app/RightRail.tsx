/*
 * Desktop contextual right rail (Design Spec §9.2, §16).
 *
 * "Optional" is the operative word: it holds context, never the only copy of a
 * control, so nothing is lost when it disappears below 900px.
 */

import { CURRENT_USER_ID, getDiscover, peekUser } from '../api/client';
import { Link, navigate } from './router';
import { session } from '../state/session';
import { useAsync } from '../lib/hooks';
import { compact } from '../lib/format';
import { Icon } from '../design-system/Icon';
import { Avatar, Button, Chip, ProgressBar } from '../components/foundation';
import { FollowButton } from '../components/social';

export function RightRail() {
  const { flags, auraBudgetLeft, auraBudgetTotal } = session.useSelector((s) => ({
    flags: s.flags,
    auraBudgetLeft: s.auraBudgetLeft,
    auraBudgetTotal: s.auraBudgetTotal,
  }));
  // Suggestions and trending topics come from the same Explore payload, whose
  // sections degrade to empty independently — so a slow ranking job leaves the rail
  // sparse rather than breaking every screen that renders it.
  const discover = useAsync(getDiscover, []);
  const me = peekUser(CURRENT_USER_ID);

  const suggestions = (discover.data?.rising ?? [])
    .filter((u) => u.id !== CURRENT_USER_ID && !u.isFollowing)
    .slice(0, 3);
  const trending = discover.data?.trending ?? [];

  return (
    <aside className="right-rail" aria-label="Contextual">
      {me && (
        <Link to={`/profile/${me.id}`} className="card rail-me">
          <Avatar seed={me.avatarSeed} name={me.displayName} size={44} ring />
          <div className="rail-me-copy">
            <span className="t-label">{me.displayName}</span>
            <span className="t-caption dim">
              {compact(me.auraLifetime)} Aura earned · {me.posts} posts
            </span>
          </div>
        </Link>
      )}

      {flags.auraBudget && (
        <section className="card rail-budget">
          <div className="rail-budget-head">
            <span className="t-label">
              <Icon name="aura" size={14} /> Today's Aura
            </span>
            <span className="t-caption dim">
              {auraBudgetLeft} / {auraBudgetTotal}
            </span>
          </div>
          <ProgressBar
            value={(auraBudgetLeft / auraBudgetTotal) * 100}
            label={`${auraBudgetLeft} of ${auraBudgetTotal} Aura left today`}
          />
          <p className="t-caption muted">
            Refills daily. Comments you write cost nothing.
          </p>
        </section>
      )}

      {suggestions.length > 0 && (
      <section className="card rail-section">
        <h2 className="t-label">People worth following</h2>
        <ul className="rail-suggestions">
          {suggestions.map((u) => (
            <li key={u.id}>
              <Link to={`/profile/${u.id}`} className="rail-suggestion">
                <Avatar seed={u.avatarSeed} name={u.displayName} size={36} />
                <span className="rail-suggestion-copy">
                  <span className="t-label">{u.displayName}</span>
                  <span className="t-caption dim">@{u.username}</span>
                </span>
              </Link>
              <FollowButton user={u} />
            </li>
          ))}
        </ul>
      </section>
      )}

      {trending.length > 0 && (
        <section className="card rail-section">
          <h2 className="t-label">Trending</h2>
          <div className="chip-row chip-row-wrap">
            {trending.slice(0, 5).map((t) => (
              <Chip key={t.topic} onClick={() => navigate('/explore')}>
                #{t.topic}
              </Chip>
            ))}
          </div>
        </section>
      )}

      {flags.leaderboard && (
        <Button variant="secondary" full icon="trophy" onClick={() => navigate('/leaderboard')}>
          Top contributors
        </Button>
      )}

      <p className="rail-legal t-micro dim">
        Prototype · Design Spec 06 · <a href="#/settings">Settings</a>
      </p>
    </aside>
  );
}
