/*
 * Content View (Design Spec §10.6).
 * Author, full content, Aura, top comments then the rest, inline reply,
 * safety controls in the overflow menu, comment skeletons and empty state.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { CURRENT_USER_ID, createComment, getComments, getPost, peekUser } from '../../api/client';
import type { AuraTarget } from '../../api/client';
import type { Comment, Post } from '../../api/types';
import { track } from '../../analytics/analytics';
import { navigate, useRoute } from '../router';
import { useAsync, useSubmit } from '../../lib/hooks';
import { compact } from '../../lib/format';
import { Icon } from '../../design-system/Icon';
import { Avatar, Button, IconButton, TextArea } from '../../components/foundation';
import { EmptyState, ErrorState, InlineError, toast } from '../../components/feedback';
import { TopAppBar } from '../../components/navigation';
import { CommentItem, CommentSkeleton, FollowButton } from '../../components/social';
import { PostCard, PostCardSkeleton } from '../../components/social/PostCard';
import { useContentActions } from '../../features/aura/useContentActions';

export default function PostView() {
  const { segments } = useRoute();
  const postId = segments[1] ?? '';

  const [post, setPost] = useState<Post | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [replyTo, setReplyTo] = useState<Comment | null>(null);
  const [draft, setDraft] = useState('');
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const postReq = useAsync(() => getPost(postId), [postId]);
  const commentsReq = useAsync(() => getComments(postId), [postId]);

  useEffect(() => {
    if (postReq.data) setPost(postReq.data);
  }, [postReq.data]);
  useEffect(() => {
    if (commentsReq.data) setComments(commentsReq.data);
  }, [commentsReq.data]);
  useEffect(() => {
    if (postId) track('comments_opened', { postId });
  }, [postId]);

  const applyAura = useCallback((target: AuraTarget, result: { aura: number; myAura: number }) => {
    if (target.type === 'post') {
      setPost((p) => (p ? { ...p, aura: result.aura, myAura: result.myAura } : p));
      return;
    }
    setComments((prev) =>
      prev.map((c) =>
        c.id === target.id
          ? { ...c, aura: result.aura, myAura: result.myAura }
          : {
              ...c,
              replies: c.replies.map((r) =>
                r.id === target.id ? { ...r, aura: result.aura, myAura: result.myAura } : r,
              ),
            },
      ),
    );
  }, []);

  const actions = useContentActions({
    onAuraAwarded: applyAura,
    onBlocked: () => navigate('/home'),
  });

  const submit = useSubmit(createComment);

  const send = async () => {
    const text = draft.trim();
    if (!text || !post) return;
    const created = await submit.run(post.id, text, replyTo?.id ?? null);
    if (!created) return;

    if (replyTo) {
      const parentId = replyTo.id;
      setComments((prev) =>
        prev.map((c) => (c.id === parentId ? { ...c, replies: [...c.replies, created] } : c)),
      );
      track('reply_created', { postId: post.id, parentId });
    } else {
      setComments((prev) => [...prev, created]);
      track('comment_created', { postId: post.id });
    }
    setPost((p) => (p ? { ...p, comments: p.comments + 1 } : p));
    setDraft('');
    setReplyTo(null);
    toast('Posted.', { tone: 'success' });
  };

  const startReply = (c: Comment) => {
    setReplyTo(c);
    composerRef.current?.focus();
  };

  const author = post ? peekUser(post.authorId) : undefined;
  const me = peekUser(CURRENT_USER_ID)!;

  return (
    <>
      <TopAppBar
        back
        title={<span className="t-h3">Post</span>}
        actions={
          author && author.id !== CURRENT_USER_ID ? <FollowButton user={author} /> : <span />
        }
      />

      <div className="content-view">
        {postReq.status === 'loading' && <PostCardSkeleton />}
        {postReq.status === 'error' && (
          <ErrorState message={postReq.error ?? ''} onRetry={postReq.reload} />
        )}

        {post && (
          <PostCard
            post={post}
            detail
            priority
            onGiveAura={actions.giveAuraToPost}
            onReport={actions.reportPost}
            onBlock={actions.blockAuthor}
          />
        )}

        {post && (
          <section className="comments" aria-labelledby="comments-title">
            <h2 id="comments-title" className="t-h3 comments-title">
              {compact(post.comments)} {post.comments === 1 ? 'comment' : 'comments'}
            </h2>

            {commentsReq.status === 'loading' && (
              <ul className="comment-list">
                <CommentSkeleton />
                <CommentSkeleton />
              </ul>
            )}

            {commentsReq.status === 'error' && (
              <InlineError message={commentsReq.error ?? ''} onRetry={commentsReq.reload} />
            )}

            {commentsReq.status === 'loaded' && comments.length === 0 && (
              <EmptyState
                icon="comment"
                title="No comments yet"
                body="Be the first to add something useful."
                action={{ label: 'Write a comment', run: () => composerRef.current?.focus() }}
              />
            )}

            {comments.length > 0 && (
              <ul className="comment-list">
                {comments.map((c, i) => (
                  <CommentItem
                    key={c.id}
                    comment={c}
                    highlightTop={i === 0 && c.aura > 0}
                    onGiveAura={actions.giveAuraToComment}
                    onReply={startReply}
                    onReport={actions.reportComment}
                  />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      {/* Inline composer, docked above the bottom nav on mobile (§10.6 "Reply"). */}
      {post && (
        <div className="reply-dock">
          {replyTo && (
            <div className="reply-context t-caption">
              <Icon name="comment" size={13} />
              Replying to {peekUser(replyTo.authorId)?.displayName}
              <IconButton name="close" size="sm" label="Cancel reply" onClick={() => setReplyTo(null)} />
            </div>
          )}
          <div className="reply-row">
            <Avatar seed={me.avatarSeed} name={me.displayName} size={34} />
            <TextArea
              ref={composerRef}
              rows={1}
              value={draft}
              maxLength={1000}
              aria-label={replyTo ? 'Write a reply' : 'Write a comment'}
              placeholder={replyTo ? 'Add your reply…' : 'Add something useful…'}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') send();
              }}
            />
            <Button size="sm" disabled={!draft.trim()} loading={submit.pending} onClick={send}>
              {replyTo ? 'Reply' : 'Post'}
            </Button>
          </div>
          {submit.error && <InlineError message={submit.error} onRetry={send} />}
        </div>
      )}

      {actions.dialogs}
    </>
  );
}
