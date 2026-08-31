/*
 * Profile / Reputation (Design Spec §10.9, §10.10).
 *
 * Reputation appears as contribution history with an explanation, never as one
 * giant number. Follower counts sit below the reputation summary, and the tone
 * is progress-oriented rather than status-shaming.
 */

import { useEffect, useState } from 'react';
import { CURRENT_USER_ID, getUser, getUserPosts, updateMe } from '../../api/client';
import type { AuraTarget } from '../../api/client';
import type { Post, User } from '../../api/types';
import { track } from '../../analytics/analytics';
import { useRoute } from '../router';
import { useAsync, useSubmit } from '../../lib/hooks';
import { compact, cx } from '../../lib/format';
import { Icon } from '../../design-system/Icon';
import { Avatar, Button, Field, Input, TextArea } from '../../components/foundation';
import { EmptyState, ErrorState, InlineError, Sheet, toast } from '../../components/feedback';
import { TopAppBar } from '../../components/navigation';
import { FollowButton, ReputationSummary } from '../../components/social';
import { PostCard, PostCardSkeleton } from '../../components/social/PostCard';
import { OverflowMenu } from '../../features/safety/SafetyMenu';
import { useContentActions } from '../../features/aura/useContentActions';

type Tab = 'posts' | 'comments' | 'about';

export default function Profile() {
  const { segments } = useRoute();
  const userId = segments[1] ?? CURRENT_USER_ID;
  const [tab, setTab] = useState<Tab>('posts');
  const [user, setUser] = useState<User | null>(null);
  const [posts, setPosts] = useState<Post[]>([]);
  const [editing, setEditing] = useState(false);

  /*
   * `/profile` with no id means "me", and the signed-in id is only known once the
   * session has been restored. Firing a request with an empty id would ask the API
   * for a user called "" and surface a validation error on what is really still the
   * loading state, so the fetch waits for an id to exist.
   */
  const userReq = useAsync(() => (userId ? getUser(userId) : new Promise<User>(() => {})), [userId]);
  const postsReq = useAsync(() => (userId ? getUserPosts(userId) : new Promise<Post[]>(() => {})), [userId]);

  useEffect(() => {
    if (userReq.data) setUser(userReq.data);
  }, [userReq.data]);
  useEffect(() => {
    if (postsReq.data) setPosts(postsReq.data);
  }, [postsReq.data]);
  useEffect(() => {
    track('profile_viewed', { userId });
  }, [userId]);

  const actions = useContentActions({
    onAuraAwarded: (target: AuraTarget, result) => {
      if (target.type !== 'post') return;
      setPosts((prev) =>
        prev.map((p) => (p.id === target.id ? { ...p, aura: result.aura, myAura: result.myAura } : p)),
      );
    },
  });

  const isMe = userId === CURRENT_USER_ID;

  if (userReq.status === 'error') {
    return (
      <>
        <TopAppBar back title={<span className="t-h3">Profile</span>} />
        <ErrorState message={userReq.error ?? ''} onRetry={userReq.reload} />
      </>
    );
  }

  return (
    <>
      <TopAppBar
        back={!isMe}
        title={<span className="t-h3">{user ? `@${user.username}` : 'Profile'}</span>}
        actions={
          user && !isMe ? (
            <OverflowMenu
              label={`More actions for ${user.displayName}`}
              actions={[
                { label: 'Share profile', icon: 'share', run: () => toast('Link copied.') },
                { label: 'Report this account', icon: 'flag', run: () => toast('Report flow opens from content.') },
                { label: `Block @${user.username}`, icon: 'block', danger: true, run: () => actions.blockAuthor(user) },
              ]}
            />
          ) : undefined
        }
      />

      <div className="profile">
        {!user && (
          <div className="card profile-head" aria-hidden="true">
            <div className="profile-identity">
              <div className="skeleton" style={{ width: 76, height: 76, borderRadius: '50%' }} />
              <div className="skeleton-lines" style={{ flex: 1 }}>
                <div className="skeleton" style={{ height: 16, width: 140 }} />
                <div className="skeleton" style={{ height: 12, width: 100 }} />
              </div>
            </div>
          </div>
        )}

        {user && (
          <>
            <header className="card profile-head">
              <div className="profile-identity">
                <Avatar seed={user.avatarSeed} name={user.displayName} size={76} ring />
                <div className="profile-names">
                  <h1 className="t-h2">{user.displayName}</h1>
                  <p className="t-body muted">@{user.username}</p>
                </div>
                <div className="profile-cta">
                  {isMe ? (
                    <Button variant="secondary" size="sm" icon="edit" onClick={() => setEditing(true)}>
                      Edit profile
                    </Button>
                  ) : (
                    <FollowButton user={user} size="md" onChanged={setUser} />
                  )}
                </div>
              </div>

              <p className="t-body-lg profile-bio">{user.bio}</p>

              <dl className="profile-stats">
                <div>
                  <dt className="t-caption dim">Posts</dt>
                  <dd className="t-label">{compact(user.posts)}</dd>
                </div>
                <div>
                  <dt className="t-caption dim">Followers</dt>
                  <dd className="t-label">{compact(user.followers)}</dd>
                </div>
                <div>
                  <dt className="t-caption dim">Following</dt>
                  <dd className="t-label">{compact(user.following)}</dd>
                </div>
                <div>
                  <dt className="t-caption dim">Joined</dt>
                  <dd className="t-label">{user.joined}</dd>
                </div>
              </dl>
            </header>

            <ReputationSummary user={user} />

            <div className="profile-tabs" role="tablist" aria-label="Profile content">
              {(['posts', 'comments', 'about'] as Tab[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  className={cx('profile-tab', 't-label', tab === t && 'is-active')}
                  onClick={() => setTab(t)}
                >
                  {t === 'posts' ? 'Posts' : t === 'comments' ? 'Comments' : 'About'}
                </button>
              ))}
            </div>

            {tab === 'posts' && (
              <>
                {postsReq.status === 'loading' && (
                  <>
                    <PostCardSkeleton withMedia={false} />
                    <PostCardSkeleton />
                  </>
                )}
                {postsReq.status === 'error' && (
                  <InlineError message={postsReq.error ?? ''} onRetry={postsReq.reload} />
                )}
                {postsReq.status === 'loaded' && posts.length === 0 && (
                  <EmptyState
                    icon="edit"
                    title={isMe ? 'You haven’t posted yet' : 'No posts yet'}
                    body={
                      isMe
                        ? 'The first one is always the worst one. Post it anyway.'
                        : 'When they post, it’ll show up here.'
                    }
                  />
                )}
                {posts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    onGiveAura={actions.giveAuraToPost}
                    onReport={actions.reportPost}
                    onBlock={actions.blockAuthor}
                  />
                ))}
              </>
            )}

            {tab === 'comments' && (
              <EmptyState
                icon="comment"
                title="Comments tab"
                body="Comment history is a later surface in the roadmap — the tab is here so the layout is real."
              />
            )}

            {tab === 'about' && (
              <section className="card about">
                <h2 className="t-h3">What Aura means here</h2>
                <p className="t-body-lg muted">
                  Aura is reputation earned from contribution — posts and comments other people found
                  worth something. It isn't a score of a person, and it can't go negative.
                </p>
                <ul className="about-list">
                  <li className="t-body">
                    <Icon name="aura" size={15} /> Earned from both posts and comments
                  </li>
                  <li className="t-body">
                    <Icon name="check" size={15} /> Always positive — there's no downvote
                  </li>
                  <li className="t-body">
                    <Icon name="clock" size={15} /> Interests: {user.topics.map((t) => `#${t}`).join(' ')}
                  </li>
                </ul>
              </section>
            )}
          </>
        )}
      </div>

      {user && isMe && (
        <EditProfileSheet open={editing} user={user} onClose={() => setEditing(false)} onSaved={setUser} />
      )}
      {actions.dialogs}
    </>
  );
}

function EditProfileSheet({
  open,
  user,
  onClose,
  onSaved,
}: {
  open: boolean;
  user: User;
  onClose: () => void;
  onSaved: (u: User) => void;
}) {
  const [displayName, setDisplayName] = useState(user.displayName);
  const [bio, setBio] = useState(user.bio);
  const submit = useSubmit(updateMe);

  const save = async () => {
    const next = await submit.run({ displayName: displayName.trim(), bio: bio.trim() });
    if (!next) return;
    onSaved(next);
    onClose();
    toast('Profile updated.', { tone: 'success' });
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Edit profile"
      footer={
        <div className="row-end">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={submit.pending} disabled={!displayName.trim()} onClick={save}>
            Save
          </Button>
        </div>
      }
    >
      <Field label="Display name">
        {({ id }) => (
          <Input id={id} value={displayName} maxLength={40} onChange={(e) => setDisplayName(e.target.value)} />
        )}
      </Field>
      <Field label="Bio" hint={`${160 - bio.length} characters left`}>
        {({ id }) => (
          <TextArea id={id} rows={3} value={bio} maxLength={160} onChange={(e) => setBio(e.target.value)} />
        )}
      </Field>
      {submit.error && <InlineError message={submit.error} onRetry={save} />}
    </Sheet>
  );
}
