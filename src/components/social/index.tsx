/* Remaining social components (Design Spec §8.2). */

import { useState } from 'react';
import type { AuraNotification, Comment, FeedSurface, User } from '../../api/types';
import { CURRENT_USER_ID, peekUser, toggleFollow } from '../../api/client';
import { track } from '../../analytics/analytics';
import { Link } from '../../app/router';
import { useSubmit } from '../../lib/hooks';
import { compact, cx, fullTime, timeAgo } from '../../lib/format';
import { Icon } from '../../design-system/Icon';
import { Avatar, Badge, Button, Skeleton } from '../foundation';
import { toast } from '../feedback';
import { AuraButton } from '../../features/aura/AuraPicker';
import { OverflowMenu } from '../../features/safety/SafetyMenu';

/* ---- Feed tabs (§10.3) --------------------------------------------------- */

export function FeedTabs({
  value,
  onChange,
}: {
  value: FeedSurface;
  onChange: (next: FeedSurface) => void;
}) {
  const tabs: { id: FeedSurface; label: string }[] = [
    { id: 'for-you', label: 'For You' },
    { id: 'following', label: 'Following' },
  ];

  return (
    <div className="feed-tabs" role="tablist" aria-label="Feed">
      {tabs.map((t) => (
        <button
          key={t.id}
          role="tab"
          type="button"
          id={`tab-${t.id}`}
          aria-selected={value === t.id}
          aria-controls="feed-panel"
          tabIndex={value === t.id ? 0 : -1}
          className={cx('feed-tab', 't-label', value === t.id && 'is-active')}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              const next = tabs.find((x) => x.id !== value)!;
              onChange(next.id);
              document.getElementById(`tab-${next.id}`)?.focus();
            }
          }}
          onClick={() => {
            if (value === t.id) return;
            onChange(t.id);
            track('feed_surface_changed', { surface: t.id });
          }}
        >
          {t.label}
        </button>
      ))}
      <span className={cx('feed-tab-indicator', value === 'following' && 'is-right')} aria-hidden="true" />
    </div>
  );
}

/* ---- Follow button ------------------------------------------------------- */

export function FollowButton({
  user,
  size = 'sm',
  onChanged,
}: {
  user: User;
  size?: 'sm' | 'md';
  onChanged?: (next: User) => void;
}) {
  const [following, setFollowing] = useState(user.isFollowing);
  const [hovering, setHovering] = useState(false);
  const submit = useSubmit(toggleFollow);

  if (user.id === CURRENT_USER_ID) return null;

  const run = async () => {
    // Optimistic: following is low-risk and reverting reads clearly if it fails.
    const optimistic = !following;
    setFollowing(optimistic);
    const next = await submit.run(user.id);
    if (!next) {
      setFollowing(!optimistic);
      toast("That didn't go through. Try again.", { tone: 'danger' });
      return;
    }
    if (optimistic) track('follow_created', { userId: user.id });
    onChanged?.(next);
  };

  return (
    <Button
      size={size}
      variant={following ? 'secondary' : 'primary'}
      loading={submit.pending}
      onClick={run}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      aria-label={following ? `Unfollow ${user.displayName}` : `Follow ${user.displayName}`}
    >
      {following ? (hovering ? 'Unfollow' : 'Following') : 'Follow'}
    </Button>
  );
}

/* ---- Comment (§8.2, §10.6) ----------------------------------------------- */

export function CommentItem({
  comment,
  onGiveAura,
  onReply,
  onReport,
  depth = 0,
  highlightTop = false,
}: {
  comment: Comment;
  onGiveAura: (comment: Comment) => void;
  onReply: (comment: Comment) => void;
  onReport: (comment: Comment) => void;
  depth?: number;
  highlightTop?: boolean;
}) {
  const author = peekUser(comment.authorId);
  if (!author) return null;
  const isMine = comment.authorId === CURRENT_USER_ID;

  return (
    <li className={cx('comment', depth > 0 && 'is-reply')}>
      <div className="comment-main">
        <Link to={`/profile/${author.id}`} aria-label={`${author.displayName}'s profile`}>
          <Avatar seed={author.avatarSeed} name={author.displayName} size={depth > 0 ? 28 : 34} />
        </Link>
        <div className="comment-body">
          <div className="comment-head">
            <span className="t-label">{author.displayName}</span>
            <span className="t-caption dim">
              <time dateTime={new Date(comment.createdAt).toISOString()} title={fullTime(comment.createdAt)}>
                {timeAgo(comment.createdAt)}
              </time>
            </span>
            {highlightTop && (
              <Badge tone="brand" icon="aura">
                Top comment
              </Badge>
            )}
            <span className="comment-head-end">
              <OverflowMenu
                label={`More actions for ${author.displayName}'s comment`}
                actions={
                  isMine
                    ? [{ label: 'Delete comment', icon: 'block', danger: true, run: () => toast('Delete is stubbed in this prototype.') }]
                    : [
                        { label: 'Report this content', icon: 'flag', run: () => onReport(comment) },
                        { label: 'Copy text', icon: 'share', run: () => toast('Copied.') },
                      ]
                }
              />
            </span>
          </div>
          <p className="t-body-lg comment-text">{comment.text}</p>
          <div className="comment-actions">
            <AuraButton
              size="sm"
              aura={comment.aura}
              myAura={comment.myAura}
              onOpen={() => onGiveAura(comment)}
              disabled={comment.canGiveAura === false}
              disabledReason={
                isMine ? "You can't give Aura to your own comment" : 'Aura is not available on this comment'
              }
            />
            <button type="button" className="act-btn act-btn-sm" onClick={() => onReply(comment)}>
              <Icon name="comment" size={14} />
              <span className="t-label">Reply</span>
            </button>
          </div>
        </div>
      </div>

      {comment.replies.length > 0 && (
        <ul className="reply-list">
          {comment.replies.map((r) => (
            <CommentItem
              key={r.id}
              comment={r}
              depth={depth + 1}
              onGiveAura={onGiveAura}
              onReply={onReply}
              onReport={onReport}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function CommentSkeleton() {
  return (
    <li className="comment" aria-hidden="true">
      <div className="comment-main">
        <Skeleton w={34} h={34} radius="50%" />
        <div className="comment-body skeleton-lines">
          <Skeleton w={120} h={11} />
          <Skeleton h={12} />
          <Skeleton h={12} w="72%" />
        </div>
      </div>
    </li>
  );
}

/* ---- Reputation summary (§10.9, §10.10) ---------------------------------- */

/**
 * Reputation is presented as contribution history with context, never as one
 * giant number implying personal worth (§10.10).
 */
export function ReputationSummary({ user }: { user: User }) {
  const total = Math.max(1, user.auraFromPosts + user.auraFromComments);
  const postShare = Math.round((user.auraFromPosts / total) * 100);

  return (
    <section className="card reputation" aria-labelledby="rep-title">
      <div className="reputation-head">
        <h2 id="rep-title" className="t-label dim">
          Aura earned
        </h2>
        <span className="t-micro dim">Contribution reputation · not a score of you</span>
      </div>

      <div className="reputation-figures">
        <div>
          <span className="t-h2 reputation-value">{compact(user.auraLifetime)}</span>
          <span className="t-caption dim">lifetime</span>
        </div>
        <div className="reputation-divider" aria-hidden="true" />
        <div>
          <span className="t-h3 reputation-value">{compact(user.auraCurrent)}</span>
          <span className="t-caption dim">this month</span>
        </div>
      </div>

      <div className="reputation-split">
        <div className="split-bar" aria-hidden="true">
          <span className="split-posts" style={{ width: `${postShare}%` }} />
          <span className="split-comments" style={{ width: `${100 - postShare}%` }} />
        </div>
        <div className="split-legend t-caption">
          <span>
            <i className="dot dot-posts" aria-hidden="true" /> {compact(user.auraFromPosts)} from posts
          </span>
          <span>
            <i className="dot dot-comments" aria-hidden="true" /> {compact(user.auraFromComments)} from comments
          </span>
        </div>
      </div>
    </section>
  );
}

/* ---- Notification item (§10.8) ------------------------------------------- */

export function NotificationItem({
  item,
  onOpen,
}: {
  item: AuraNotification;
  onOpen: (item: AuraNotification) => void;
}) {
  const actor = item.actorId ? peekUser(item.actorId) : undefined;
  const others = (item.groupedActorIds?.length ?? 0) - 1;

  const glyph =
    item.kind === 'aura' ? 'aura-fill' : item.kind === 'mention' ? 'comment' : item.kind === 'follow' ? 'user' : 'settings';

  return (
    <li>
      <button type="button" className={cx('notification', !item.read && 'is-unread')} onClick={() => onOpen(item)}>
        <span className="notification-avatar">
          {actor ? (
            <Avatar seed={actor.avatarSeed} name={actor.displayName} size={40} />
          ) : (
            <span className="system-avatar" aria-hidden="true">
              <Icon name="settings" size={18} />
            </span>
          )}
          <span className={cx('notification-kind', `is-${item.kind}`)} aria-hidden="true">
            <Icon name={glyph} size={11} strokeWidth={2.2} />
          </span>
        </span>

        <span className="notification-body">
          <span className="t-body-lg">
            {actor && <strong>{actor.displayName}</strong>}
            {others > 0 && (
              <span className="muted">
                {' '}
                and {others} {others === 1 ? 'other' : 'others'}
              </span>
            )}{' '}
            {item.body}
            {item.amount ? <span className="notification-amount"> +{item.amount}</span> : null}
          </span>
          <span className="t-caption dim">{timeAgo(item.createdAt)}</span>
        </span>

        {/* Unread is shape + text, not colour alone (§15). */}
        {!item.read && (
          <>
            <span className="notification-dot" aria-hidden="true" />
            <span className="sr-only">Unread</span>
          </>
        )}
      </button>
    </li>
  );
}

/* ---- Search result (§10.11) ---------------------------------------------- */

export function UserRow({ user, onChanged }: { user: User; onChanged?: (u: User) => void }) {
  return (
    <li className="user-row">
      <Link
        to={`/profile/${user.id}`}
        className="user-row-id"
        onClick={() => track('discovery_click', { userId: user.id })}
      >
        <Avatar seed={user.avatarSeed} name={user.displayName} size={44} />
        <span className="user-row-copy">
          <span className="t-label">{user.displayName}</span>
          <span className="t-caption dim">@{user.username}</span>
          <span className="t-caption muted user-row-bio">{user.bio}</span>
        </span>
      </Link>
      <FollowButton user={user} onChanged={onChanged} />
    </li>
  );
}
