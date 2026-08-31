/*
 * Home Feed (Design Spec §10.3).
 * For You / Following, skeleton cards, cursor-paginated infinite scroll,
 * preserved scroll position, and real empty / error states.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { getFeed } from '../../api/client';
import type { AuraTarget } from '../../api/client';
import type { FeedSurface, Post } from '../../api/types';
import { track } from '../../analytics/analytics';
import { navigate } from '../router';
import { useInView } from '../../lib/hooks';
import { session } from '../../state/session';
import { Icon } from '../../design-system/Icon';
import { IconButton, Spinner } from '../../components/foundation';
import { EmptyState, ErrorState, InlineError } from '../../components/feedback';
import { BrandMark, TopAppBar } from '../../components/navigation';
import { FeedTabs } from '../../components/social';
import { PostCard, PostCardSkeleton } from '../../components/social/PostCard';
import { useContentActions } from '../../features/aura/useContentActions';

export default function Home() {
  const [surface, setSurface] = useState<FeedSurface>('for-you');
  const [posts, setPosts] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const unread = session.useSelector((s) => s.unread);
  const seen = useRef(new Set<string>());

  const actions = useContentActions({
    onAuraAwarded: (target: AuraTarget, result) => {
      if (target.type !== 'post') return;
      setPosts((prev) =>
        prev.map((p) => (p.id === target.id ? { ...p, aura: result.aura, myAura: result.myAura } : p)),
      );
    },
    onBlocked: (userId) => setPosts((prev) => prev.filter((p) => p.authorId !== userId)),
  });

  const loadFirstPage = useCallback(
    (next: FeedSurface) => {
      setStatus('loading');
      setError(null);
      setPageError(null);
      getFeed(next, null)
        .then((page) => {
          setPosts(page.items);
          setCursor(page.nextCursor);
          setStatus('loaded');
        })
        .catch((err: Error) => {
          setError(err.message);
          setStatus('error');
        });
    },
    [],
  );

  useEffect(() => {
    loadFirstPage(surface);
  }, [surface, loadFirstPage]);

  const loadMore = useCallback(() => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setPageError(null);
    getFeed(surface, cursor)
      .then((page) => {
        setPosts((prev) => [...prev, ...page.items]);
        setCursor(page.nextCursor);
      })
      .catch((err: Error) => setPageError(err.message))
      .finally(() => setLoadingMore(false));
  }, [cursor, loadingMore, surface]);

  const sentinel = useInView(loadMore, status === 'loaded' && cursor !== null && !pageError);

  // Feed impressions, deduped per session (§21).
  useEffect(() => {
    posts.forEach((p) => {
      if (seen.current.has(p.id)) return;
      seen.current.add(p.id);
      track('feed_impression', { postId: p.id, surface });
    });
  }, [posts, surface]);

  return (
    <>
      <TopAppBar
        title={
          <span className="brand brand-mobile">
            <BrandMark size={28} />
            <span className="t-h3 brand-word">Aura</span>
          </span>
        }
        actions={
          <IconButton
            name="bell"
            label={unread > 0 ? `Activity, ${unread} unread` : 'Activity'}
            badge={unread > 0}
            onClick={() => navigate('/activity')}
          />
        }
      >
        <FeedTabs value={surface} onChange={setSurface} />
      </TopAppBar>

      <div id="feed-panel" role="tabpanel" aria-labelledby={`tab-${surface}`} className="feed">
        {status === 'loading' && (
          <>
            <span className="sr-only" role="status">
              Loading your feed
            </span>
            <PostCardSkeleton withMedia={false} />
            <PostCardSkeleton />
            <PostCardSkeleton withMedia={false} />
          </>
        )}

        {status === 'error' && <ErrorState message={error ?? ''} onRetry={() => loadFirstPage(surface)} />}

        {status === 'loaded' && posts.length === 0 && (
          <EmptyState
            icon="globe"
            title={surface === 'following' ? 'Nothing from your follows yet' : 'Your feed is quiet'}
            body={
              surface === 'following'
                ? "You're not following anyone who's posted recently. Explore finds people worth following."
                : 'Explore people and topics to get started.'
            }
            action={{ label: 'Go to Explore', run: () => navigate('/explore') }}
          />
        )}

        {status === 'loaded' &&
          posts.map((post, i) => (
            <PostCard
              key={post.id}
              post={post}
              priority={i < 2}
              onGiveAura={actions.giveAuraToPost}
              onReport={actions.reportPost}
              onBlock={actions.blockAuthor}
            />
          ))}

        {status === 'loaded' && cursor && !pageError && (
          <div ref={sentinel} className="feed-sentinel">
            {loadingMore && <Spinner size={20} label="Loading more posts" />}
          </div>
        )}

        {pageError && <InlineError message={pageError} onRetry={loadMore} />}

        {status === 'loaded' && !cursor && posts.length > 0 && (
          <p className="feed-end t-caption dim">
            <Icon name="check" size={14} /> You're all caught up.
          </p>
        )}
      </div>

      {actions.dialogs}
    </>
  );
}
