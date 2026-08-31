/*
 * One place that owns the Give Aura / Report / Block flows plus the dialogs they
 * open. Feed, Content View, Explore and Profile all consume the same instance,
 * which is the §8.4 composition rule applied to behaviour rather than styling.
 */

import { useCallback, useState, type ReactNode } from 'react';
import type { AuraTarget } from '../../api/client';
import type { Comment, Post, User } from '../../api/types';
import { peekUser } from '../../api/client';
import { AuraPicker } from './AuraPicker';
import { BlockDialog, ReportSheet } from '../safety/SafetyMenu';

export interface AuraResult {
  aura: number;
  myAura: number;
  amount: number;
}

export function useContentActions(opts: {
  onAuraAwarded?: (target: AuraTarget, result: AuraResult) => void;
  onBlocked?: (userId: string) => void;
}) {
  const [auraTarget, setAuraTarget] = useState<AuraTarget | null>(null);
  const [auraAuthor, setAuraAuthor] = useState('');
  const [reportTarget, setReportTarget] = useState<AuraTarget | null>(null);
  const [blockTarget, setBlockTarget] = useState<User | null>(null);

  const giveAuraToPost = useCallback((post: Post) => {
    setAuraAuthor(peekUser(post.authorId)?.displayName ?? 'them');
    setAuraTarget({ type: 'post', id: post.id });
  }, []);

  const giveAuraToComment = useCallback((comment: Comment) => {
    setAuraAuthor(peekUser(comment.authorId)?.displayName ?? 'them');
    setAuraTarget({ type: 'comment', id: comment.id });
  }, []);

  const reportPost = useCallback((post: Post) => setReportTarget({ type: 'post', id: post.id }), []);
  const reportComment = useCallback((c: Comment) => setReportTarget({ type: 'comment', id: c.id }), []);
  const blockAuthor = useCallback((user: User) => setBlockTarget(user), []);

  const dialogs: ReactNode = (
    <>
      <AuraPicker
        open={auraTarget !== null}
        target={auraTarget}
        authorName={auraAuthor}
        onClose={() => setAuraTarget(null)}
        onAwarded={(result) => {
          if (auraTarget) opts.onAuraAwarded?.(auraTarget, result);
        }}
      />
      <ReportSheet open={reportTarget !== null} target={reportTarget} onClose={() => setReportTarget(null)} />
      <BlockDialog
        open={blockTarget !== null}
        userId={blockTarget?.id ?? null}
        username={blockTarget?.username ?? ''}
        onClose={() => setBlockTarget(null)}
        onBlocked={() => {
          if (blockTarget) opts.onBlocked?.(blockTarget.id);
        }}
      />
    </>
  );

  return { giveAuraToPost, giveAuraToComment, reportPost, reportComment, blockAuthor, dialogs };
}
