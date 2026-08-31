/* Domain types. Names follow the UI → API map in Design Spec §20. */

export type ID = string;

export interface User {
  id: ID;
  username: string;
  displayName: string;
  bio: string;
  avatarSeed: number;
  /** Aura earned in the current period — the number shown as "current". */
  auraCurrent: number;
  /** Lifetime contribution reputation (§10.10 — never framed as personal worth). */
  auraLifetime: number;
  auraFromPosts: number;
  auraFromComments: number;
  posts: number;
  followers: number;
  following: number;
  isFollowing: boolean;
  joined: string;
  topics: string[];
}

export type MediaKind = 'none' | 'image' | 'video';

export interface Media {
  /** Server-side asset id, present once the file has been uploaded. */
  id?: ID;
  kind: MediaKind;
  /** Deterministic seed → locally generated gradient art. No network fetch. */
  seed: number;
  /** Set once processing finishes; until then the gradient stands in. */
  url?: string;
  alt: string;
  aspect: '1:1' | '4:5' | '16:9';
  glyph?: string;
  /** Video only. */
  duration?: string;
}

export type ModerationState = 'ok' | 'pending' | 'restricted' | 'removed';

export interface Post {
  id: ID;
  authorId: ID;
  createdAt: number;
  text: string;
  media: Media | null;
  aura: number;
  /** Aura the viewer has already given to this post, if any. */
  myAura: number;
  comments: number;
  topic: string;
  /** Why this landed in the viewer's feed (§10.4 item 5). */
  reason?: string;
  moderation: ModerationState;
  rising?: boolean;
  /*
   * What the viewer may do, decided by the server (§10.4). The client used to infer
   * this from "is the author me?", which is only one of several reasons an action
   * can be unavailable — the post may be restricted, or self-award may be enabled.
   */
  canGiveAura?: boolean;
  canComment?: boolean;
  canReport?: boolean;
}

export interface Comment {
  id: ID;
  postId: ID;
  parentId: ID | null;
  authorId: ID;
  createdAt: number;
  text: string;
  aura: number;
  myAura: number;
  replies: Comment[];
  canGiveAura?: boolean;
  canReport?: boolean;
}

export type NotificationKind = 'aura' | 'mention' | 'follow' | 'system';

export interface AuraNotification {
  id: ID;
  kind: NotificationKind;
  actorId: ID | null;
  /**
   * How many notifications this row folds together (§10.8). The API sends one
   * representative actor and a count, not the whole list, so this is a number
   * rather than a set of ids — 1 means the row stands for itself.
   */
  groupCount: number;
  amount?: number;
  body: string;
  createdAt: number;
  read: boolean;
  /** Deep link target (§9.3, §10.8). */
  href: string;
}

export type FeedSurface = 'for-you' | 'following';

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export interface DiscoverPayload {
  trending: { topic: string; posts: number }[];
  rising: User[];
  topComments: Comment[];
  popular: Post[];
}

export interface LeaderboardEntry {
  rank: number;
  user: User;
  aura: number;
  category: string;
}
