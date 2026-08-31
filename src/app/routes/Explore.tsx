/*
 * Explore / Discovery (Design Spec §10.11).
 *
 * Search with recent terms, trending topic chips, Rising contributors and Top
 * Comments — the last two behind flags, since §27 puts their launch timing on the
 * roadmap. Top Comments are rendered as standalone contributions, per §10.11.
 */

import { useEffect, useMemo, useState } from 'react';
import { getDiscover, peekUser, search } from '../../api/client';
import type { AuraTarget } from '../../api/client';
import type { Comment, Post, User } from '../../api/types';
import { track } from '../../analytics/analytics';
import { Link, navigate } from '../router';
import { useAsync, useDebounced } from '../../lib/hooks';
import { compact, cx, timeAgo } from '../../lib/format';
import { session } from '../../state/session';
import { Icon } from '../../design-system/Icon';
import { Avatar, Badge, Chip, Skeleton } from '../../components/foundation';
import { EmptyState, ErrorState } from '../../components/feedback';
import { TopAppBar } from '../../components/navigation';
import { UserRow } from '../../components/social';
import { PostCard } from '../../components/social/PostCard';
import { useContentActions } from '../../features/aura/useContentActions';

const RECENT_KEY = 'aura.recent.v1';

export default function Explore() {
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const [results, setResults] = useState<{ users: User[]; posts: Post[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const [popular, setPopular] = useState<Post[]>([]);
  const flags = session.useSelector((s) => s.flags);
  const debounced = useDebounced(query, 300);

  const discover = useAsync(getDiscover, []);

  useEffect(() => {
    if (discover.data) setPopular(discover.data.popular);
  }, [discover.data]);

  useEffect(() => {
    const term = debounced.trim();
    if (!term) {
      setResults(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    let alive = true;
    search(term)
      .then((r) => {
        if (!alive) return;
        setResults(r);
        track('search_submitted', { term, users: r.users.length, posts: r.posts.length });
      })
      .finally(() => alive && setSearching(false));
    return () => {
      alive = false;
    };
  }, [debounced]);

  const actions = useContentActions({
    onAuraAwarded: (target: AuraTarget, result) => {
      if (target.type !== 'post') return;
      setPopular((prev) =>
        prev.map((p) => (p.id === target.id ? { ...p, aura: result.aura, myAura: result.myAura } : p)),
      );
    },
  });

  const commitSearch = (term: string) => {
    const t = term.trim();
    if (!t) return;
    setQuery(t);
    setRecent((prev) => {
      const next = [t, ...prev.filter((r) => r !== t)].slice(0, 6);
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      return next;
    });
  };

  const hasResults = useMemo(
    () => Boolean(results && (results.users.length || results.posts.length)),
    [results],
  );

  return (
    <>
      <TopAppBar title={<span className="t-h3">Explore</span>}>
        <form
          className="search-form"
          role="search"
          onSubmit={(e) => {
            e.preventDefault();
            commitSearch(query);
          }}
        >
          <label className="search-field">
            <Icon name="search" size={18} />
            <span className="sr-only">Search people, posts and topics</span>
            <input
              className="search-input"
              type="search"
              value={query}
              placeholder="Search people, posts, topics"
              onChange={(e) => setQuery(e.target.value)}
            />
            {searching && <span className="spinner" style={{ width: 15, height: 15 }} aria-hidden="true" />}
            {query && !searching && (
              <button type="button" className="icon-btn icon-btn-sm" aria-label="Clear search" onClick={() => setQuery('')}>
                <Icon name="close" size={16} />
              </button>
            )}
          </label>
        </form>
      </TopAppBar>

      <div className="explore">
        {/* --- results mode ------------------------------------------------- */}
        {results && (
          <>
            {!hasResults && !searching && (
              <EmptyState
                icon="search"
                title={`No matches for "${debounced}"`}
                body="Try a broader term, or browse a trending topic below."
                action={{ label: 'Clear search', run: () => setQuery('') }}
              />
            )}

            {results.users.length > 0 && (
              <section className="explore-section">
                <h2 className="t-label dim section-title">People</h2>
                <ul className="user-list">
                  {results.users.map((u) => (
                    <UserRow key={u.id} user={u} />
                  ))}
                </ul>
              </section>
            )}

            {results.posts.length > 0 && (
              <section className="explore-section">
                <h2 className="t-label dim section-title">Posts</h2>
                {results.posts.map((p) => (
                  <PostCard
                    key={p.id}
                    post={p}
                    onGiveAura={actions.giveAuraToPost}
                    onReport={actions.reportPost}
                    onBlock={actions.blockAuthor}
                  />
                ))}
              </section>
            )}
          </>
        )}

        {/* --- discovery mode ------------------------------------------------ */}
        {!results && (
          <>
            {recent.length > 0 && (
              <section className="explore-section">
                <h2 className="t-label dim section-title">Recent searches</h2>
                <div className="chip-row chip-row-wrap">
                  {recent.map((r) => (
                    <Chip key={r} onClick={() => setQuery(r)}>
                      <Icon name="clock" size={13} /> {r}
                    </Chip>
                  ))}
                  <button
                    type="button"
                    className="link-btn t-label"
                    onClick={() => {
                      setRecent([]);
                      localStorage.removeItem(RECENT_KEY);
                    }}
                  >
                    Clear
                  </button>
                </div>
              </section>
            )}

            {discover.status === 'loading' && (
              <div className="explore-section" aria-hidden="true">
                <Skeleton h={16} w={120} />
                <div className="chip-row chip-row-wrap" style={{ marginTop: 12 }}>
                  {[72, 96, 84, 110, 64].map((w, i) => (
                    <Skeleton key={i} w={w} h={32} radius="var(--radius-pill)" />
                  ))}
                </div>
              </div>
            )}

            {discover.status === 'error' && (
              <ErrorState message={discover.error ?? ''} onRetry={discover.reload} />
            )}

            {discover.data && (
              <>
                <section className="explore-section">
                  <h2 className="t-label dim section-title">Trending topics</h2>
                  <div className="chip-row chip-row-wrap">
                    {discover.data.trending.map((t) => (
                      <Chip
                        key={t.topic}
                        count={t.posts}
                        onClick={() => {
                          commitSearch(t.topic);
                          track('discovery_click', { topic: t.topic });
                        }}
                      >
                        #{t.topic}
                      </Chip>
                    ))}
                  </div>
                </section>

                {flags.rising && (
                  <section className="explore-section">
                    <div className="section-head">
                      <h2 className="t-label dim section-title">Rising</h2>
                      <span className="t-micro dim">Contributors gaining Aura this week</span>
                    </div>
                    <ul className="rising-row">
                      {discover.data.rising.map((u) => (
                        <li key={u.id} className="rising-card">
                          <Link to={`/profile/${u.id}`} onClick={() => track('discovery_click', { userId: u.id })}>
                            <Avatar seed={u.avatarSeed} name={u.displayName} size={52} ring />
                            <span className="t-label rising-name">{u.displayName}</span>
                            <span className="t-caption dim">@{u.username}</span>
                            <Badge tone="warm" icon="trend">
                              +{compact(u.auraCurrent)}
                            </Badge>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                {flags.topComments && (
                  <section className="explore-section">
                    <div className="section-head">
                      <h2 className="t-label dim section-title">Top comments</h2>
                      <span className="t-micro dim">Comments worth reading on their own</span>
                    </div>
                    <ul className="top-comments">
                      {discover.data.topComments.map((c) => (
                        <TopComment key={c.id} comment={c} />
                      ))}
                    </ul>
                  </section>
                )}

                <section className="explore-section">
                  <h2 className="t-label dim section-title">Popular right now</h2>
                  {popular.map((p) => (
                    <PostCard
                      key={p.id}
                      post={p}
                      onGiveAura={actions.giveAuraToPost}
                      onReport={actions.reportPost}
                      onBlock={actions.blockAuthor}
                    />
                  ))}
                </section>

                {flags.leaderboard && (
                  <button type="button" className="card leaderboard-teaser" onClick={() => navigate('/leaderboard')}>
                    <span className="teaser-glyph" aria-hidden="true">
                      <Icon name="trophy" size={20} />
                    </span>
                    <span>
                      <span className="t-label">Top contributors</span>
                      <span className="t-caption dim">Optional — browsing it changes nothing about your feed.</span>
                    </span>
                    <Icon name="chevron" size={18} />
                  </button>
                )}
              </>
            )}
          </>
        )}
      </div>

      {actions.dialogs}
    </>
  );
}

/** A top comment is a first-class discovery card, not a preview of its post. */
function TopComment({ comment }: { comment: Comment }) {
  const author = peekUser(comment.authorId);
  if (!author) return null;
  return (
    <li>
      <Link to={`/post/${comment.postId}`} className={cx('card', 'top-comment')}>
        <div className="top-comment-head">
          <Avatar seed={author.avatarSeed} name={author.displayName} size={28} />
          <span className="t-label">{author.displayName}</span>
          <span className="t-caption dim">{timeAgo(comment.createdAt)}</span>
        </div>
        <p className="t-body-lg">{comment.text}</p>
        <span className="top-comment-aura t-caption">
          <Icon name="aura-fill" size={14} /> {compact(comment.aura)} Aura
        </span>
      </Link>
    </li>
  );
}
