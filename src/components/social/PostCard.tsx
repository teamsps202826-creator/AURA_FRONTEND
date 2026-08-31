/*
 * Post Card + its parts (Design Spec §8.2, §10.4).
 *
 * Hierarchy is fixed by §10.4 and enforced by the DOM order here:
 *   1 author  2 contribution text  3 media  4 aura/comment/secondary  5 reason
 * Follower counts and lifetime Aura are deliberately absent from the card.
 */

import { memo, useState } from 'react';
import type { Media, Post, User } from '../../api/types';
import { CURRENT_USER_ID, peekUser } from '../../api/client';
import { track } from '../../analytics/analytics';
import { Link, navigate } from '../../app/router';
import { compact, cx, fullTime, mediaHue, timeAgo } from '../../lib/format';
import { session } from '../../state/session';
import { Icon } from '../../design-system/Icon';
import { Avatar, Badge, IconButton, Skeleton } from '../foundation';
import { toast } from '../feedback';
import { AuraButton } from '../../features/aura/AuraPicker';
import { ModerationNotice, OverflowMenu } from '../../features/safety/SafetyMenu';

/* ---- Media --------------------------------------------------------------- */

/**
 * Uploaded media once it has a URL, and a generated gradient until then.
 *
 * The gradient is not decoration — the media pipeline publishes a post before
 * processing finishes, so there is a real window where the asset exists but has no
 * URL yet. Rendering the placeholder at the final aspect ratio means the card never
 * reflows when the image arrives.
 */
export function MediaBlock({ media, priority = false }: { media: Media; priority?: boolean }) {
  const h = mediaHue(media.seed);
  const ratio = media.aspect === '1:1' ? '1 / 1' : media.aspect === '4:5' ? '4 / 5' : '16 / 9';

  return (
    <figure
      className="media"
      style={{
        aspectRatio: ratio,
        // Offsets stay small so the gradient never wanders out of the brand band.
        background: `radial-gradient(120% 120% at 20% 15%, hsl(${h} 74% 64%) 0%, hsl(${(h + 22) % 360} 66% 46%) 48%, hsl(${(h + 46) % 360} 58% 26%) 100%)`,
        contentVisibility: priority ? 'visible' : 'auto',
      }}
      role={media.url && media.kind === 'image' ? undefined : 'img'}
      aria-label={media.url && media.kind === 'image' ? undefined : media.alt}
    >
      {media.url && media.kind === 'image' ? (
        <img
          className="media-img"
          src={media.url}
          alt={media.alt}
          // Above-the-fold media is worth fetching immediately; everything else waits
          // for the viewport (§24's performance budget).
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
        />
      ) : (
        <span className="media-glyph" aria-hidden="true">
          {media.glyph}
        </span>
      )}
      {media.kind === 'video' && (
        <>
          <span className="media-play" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor">
              <path d="M8 5.5v13l11-6.5z" />
            </svg>
          </span>
          <span className="media-duration t-micro" aria-hidden="true">
            {media.duration}
          </span>
        </>
      )}
    </figure>
  );
}

/* ---- Author header ------------------------------------------------------- */

export function AuthorHeader({
  author,
  createdAt,
  right,
  compactMode = false,
}: {
  author: User;
  createdAt: number;
  right?: React.ReactNode;
  compactMode?: boolean;
}) {
  return (
    <header className="author">
      <Link
        to={`/profile/${author.id}`}
        className="author-id"
        onClick={() => track('profile_viewed', { userId: author.id, from: 'post_header' })}
      >
        <Avatar seed={author.avatarSeed} name={author.displayName} size={compactMode ? 32 : 40} />
        <span className="author-names">
          <span className="t-label author-name">{author.displayName}</span>
          <span className="t-caption dim author-meta">
            @{author.username} ·{' '}
            <time dateTime={new Date(createdAt).toISOString()} title={fullTime(createdAt)}>
              {timeAgo(createdAt)}
            </time>
          </span>
        </span>
      </Link>
      {right}
    </header>
  );
}

/* ---- Post card ----------------------------------------------------------- */

interface PostCardProps {
  post: Post;
  onGiveAura: (post: Post) => void;
  onReport: (post: Post) => void;
  onBlock: (author: User) => void;
  /** Full view renders the whole caption; the feed clamps it. */
  detail?: boolean;
  priority?: boolean;
}

function PostCardImpl({ post, onGiveAura, onReport, onBlock, detail = false, priority = false }: PostCardProps) {
  const author = peekUser(post.authorId);
  const [saved, setSaved] = useState(false);
  const saveAndShare = session.useSelector((s) => s.flags.saveAndShare);

  if (!author) return null;
  if (post.moderation === 'removed') {
    return (
      <article className="card post-card is-removed">
        <ModerationNotice state="removed" />
      </article>
    );
  }

  const isMine = post.authorId === CURRENT_USER_ID;

  const open = () => {
    track('post_opened', { postId: post.id, from: detail ? 'detail' : 'feed' });
    track('feed_click', { postId: post.id });
    navigate(`/post/${post.id}`);
  };

  return (
    <article className={cx('card', 'post-card', detail && 'is-detail')} aria-labelledby={`post-${post.id}-author`}>
      <AuthorHeader
        author={author}
        createdAt={post.createdAt}
        right={
          <div className="author-actions">
            {post.rising && (
              <Badge tone="warm" icon="trend">
                Rising
              </Badge>
            )}
            <OverflowMenu
              label={`More actions for ${author.displayName}'s post`}
              actions={
                isMine
                  ? [
                      { label: 'Copy link', icon: 'share', run: () => toast('Link copied.') },
                      { label: 'Delete post', icon: 'block', danger: true, run: () => toast('Delete is stubbed in this prototype.') },
                    ]
                  : [
                      { label: 'Copy link', icon: 'share', run: () => toast('Link copied.') },
                      { label: 'Not interested', icon: 'close', run: () => toast('Got it — we\'ll show less like this.') },
                      { label: 'Report this content', icon: 'flag', run: () => onReport(post) },
                      { label: `Block @${author.username}`, icon: 'block', danger: true, run: () => onBlock(author) },
                    ]
              }
            />
          </div>
        }
      />
      <span id={`post-${post.id}-author`} className="sr-only">
        Post by {author.displayName}
      </span>

      {/* 2. Contribution text — the dominant element (§2.2 "content dominant"). */}
      <div className={cx('post-text', 't-body-lg', !detail && 'is-clamped')}>
        {detail ? post.text : <button type="button" className="post-text-btn" onClick={open}>{post.text}</button>}
      </div>

      {/* 3. Media */}
      {post.media && post.media.kind !== 'none' && (
        <div className="post-media" onClick={detail ? undefined : open}>
          <MediaBlock media={post.media} priority={priority} />
        </div>
      )}

      {post.moderation === 'pending' && <ModerationNotice state="pending" />}
      {post.moderation === 'restricted' && <ModerationNotice state="restricted" />}

      {/* 4. Interaction row */}
      <div className="post-actions">
        <AuraButton
          aura={post.aura}
          myAura={post.myAura}
          onOpen={() => onGiveAura(post)}
          /*
           * The server decides eligibility and says so on the post (§10.4). Being the
           * author is only one reason it can be unavailable — a post still processing
           * is another — so the client no longer infers it. `isMine` remains the right
           * test for the *reason* shown, since that is the case people hit.
           */
          disabled={post.canGiveAura === false}
          disabledReason={isMine ? "You can't give Aura to your own post" : 'Aura is not available on this post'}
        />
        <button
          type="button"
          className="act-btn"
          onClick={open}
          aria-label={`${post.comments} comments. Open post.`}
        >
          <Icon name="comment" size={18} />
          <span className="t-label">{compact(post.comments)}</span>
        </button>
        <div className="post-actions-end">
          {saveAndShare && (
            <>
              <IconButton
                name="bookmark"
                size="sm"
                label={saved ? 'Saved. Remove from saved' : 'Save post'}
                active={saved}
                onClick={() => {
                  setSaved((s) => !s);
                  toast(saved ? 'Removed from saved.' : 'Saved.');
                }}
              />
              <IconButton name="share" size="sm" label="Share post" onClick={() => toast('Link copied.')} />
            </>
          )}
        </div>
      </div>

      {/* 5. Discovery reason — last, never above the contribution (§10.4). */}
      {post.reason && !detail && (
        <p className="post-reason t-micro dim">
          <Icon name="sliders" size={12} /> {post.reason}
        </p>
      )}
    </article>
  );
}

export const PostCard = memo(PostCardImpl);

/* ---- Skeleton (§10.3 "Skeleton post cards") ------------------------------ */

export function PostCardSkeleton({ withMedia = true }: { withMedia?: boolean }) {
  return (
    <div className="card post-card" aria-hidden="true">
      <div className="author">
        <div className="author-id">
          <Skeleton w={40} h={40} radius="50%" />
          <span className="author-names">
            <Skeleton w={104} h={12} />
            <Skeleton w={140} h={10} />
          </span>
        </div>
      </div>
      <div className="skeleton-lines">
        <Skeleton h={12} />
        <Skeleton h={12} w="92%" />
        <Skeleton h={12} w="64%" />
      </div>
      {withMedia && <Skeleton h={200} radius="var(--radius-card)" />}
      <div className="skeleton-actions">
        <Skeleton w={72} h={30} radius="var(--radius-pill)" />
        <Skeleton w={62} h={30} radius="var(--radius-pill)" />
      </div>
    </div>
  );
}
