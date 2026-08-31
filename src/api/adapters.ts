/*
 * API representations → UI domain types.
 *
 * The API is snake_case and models the contract (Document 05); the UI is camelCase
 * and models the screens (Design Spec 06). Translating in one place means neither
 * side has to compromise, and a contract change lands here rather than in fifteen
 * components.
 *
 * Two things this file owns beyond renaming:
 *
 *   Avatar seeds. The design system draws deterministic gradient avatars from a
 *   numeric seed; the API returns an `avatar_url` that is null until someone uploads
 *   one. Hashing the user id gives every account a stable identity-linked avatar with
 *   no network fetch, and a real upload takes precedence when one exists.
 *
 *   The synchronous user cache. Components call `peekUser(id)` during render, so
 *   there has to be an already-resolved answer. Every response that carries an author
 *   block feeds the cache, which is why a feed page is enough to render its own cards
 *   without a second request per author.
 */

import type {
  AuraNotification,
  Comment,
  Media,
  NotificationKind,
  Post,
  User,
} from './types';

/* ---- wire shapes ---------------------------------------------------------- */

export interface ApiAuthor {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
}

export interface ApiUser extends ApiAuthor {
  bio: string | null;
  aura: { current: number; lifetime: number; from_posts: number; from_comments: number; velocity: number; level: number };
  counts: { posts: number; followers: number; following: number };
  topics: string[];
  joined_at: string;
  viewer?: { is_self: boolean; is_following: boolean; is_followed_by: boolean; is_muted: boolean };
}

export interface ApiMe extends ApiUser {
  email: string;
  role: string;
  status: string;
  email_verified: boolean;
}

export interface ApiMedia {
  id: string;
  kind: 'image' | 'video';
  url: string | null;
  alt: string | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  status: string;
}

export interface ApiPost {
  id: string;
  author: ApiAuthor;
  post_type: string;
  caption: string | null;
  topic: string | null;
  media: ApiMedia[];
  aura: number;
  viewer_aura: number;
  comment_count: number;
  created_at: string;
  published_at: string | null;
  moderation: 'ok' | 'processing' | 'restricted';
  reason?: string;
  actions: { can_edit: boolean; can_delete: boolean; can_give_aura: boolean; can_comment: boolean; can_report: boolean };
}

export interface ApiComment {
  id: string;
  post_id: string;
  parent_id: string | null;
  author: ApiAuthor;
  text: string;
  aura: number;
  viewer_aura: number;
  reply_count: number;
  created_at: string;
  edited_at: string | null;
  replies?: ApiComment[];
  actions: { can_edit: boolean; can_delete: boolean; can_give_aura: boolean; can_report: boolean };
}

export interface ApiNotification {
  id: string;
  type: string;
  actor: ApiAuthor | null;
  group_count: number;
  entity: { type: string | null; id: string | null };
  payload: Record<string, unknown>;
  href: string;
  read: boolean;
  created_at: string;
}

/* ---- user cache ----------------------------------------------------------- */

const users = new Map<string, User>();
/** Ids whose cache entry came from a full profile, not an embedded author block. */
const complete = new Set<string>();

export const peekUser = (id: string): User | undefined => users.get(id);

export const cachedUsers = (): User[] => [...users.values()];

/**
 * Author blocks carry four fields; a profile carries everything. Caching an author
 * block over a profile would blank out follower counts mid-scroll, so a partial
 * record never replaces a complete one — it only fills a gap.
 */
function cache(user: User, isComplete: boolean): User {
  const existing = users.get(user.id);
  if (existing && complete.has(user.id) && !isComplete) {
    // Refresh the identity fields, which are the only ones an author block owns.
    const merged: User = { ...existing, username: user.username, displayName: user.displayName };
    users.set(user.id, merged);
    return merged;
  }
  const merged = existing ? { ...existing, ...user } : user;
  users.set(user.id, merged);
  if (isComplete) complete.add(user.id);
  return merged;
}

export function forgetUsers(): void {
  users.clear();
  complete.clear();
}

/* ---- helpers -------------------------------------------------------------- */

/** FNV-1a over the id: stable across sessions, well spread across the palette. */
export function avatarSeed(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash % 360;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function joinedLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
}

const epoch = (iso: string | null | undefined): number => {
  if (!iso) return Date.now();
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? Date.now() : ms;
};

/* ---- users ---------------------------------------------------------------- */

/**
 * An embedded author. The zeroed counts are honest placeholders: the API omits them
 * from author blocks on purpose (a feed card must not need a profile fetch), and the
 * card hierarchy in §10.4 deliberately shows no follower counts.
 */
export function toAuthor(api: ApiAuthor): User {
  return cache(
    {
      id: api.id,
      username: api.username,
      displayName: api.display_name,
      bio: '',
      avatarSeed: avatarSeed(api.id),
      auraCurrent: 0,
      auraLifetime: 0,
      auraFromPosts: 0,
      auraFromComments: 0,
      posts: 0,
      followers: 0,
      following: 0,
      isFollowing: false,
      joined: '',
      topics: [],
    },
    false,
  );
}

export function toUser(api: ApiUser): User {
  return cache(
    {
      id: api.id,
      username: api.username,
      displayName: api.display_name,
      bio: api.bio ?? '',
      avatarSeed: avatarSeed(api.id),
      auraCurrent: api.aura.current,
      auraLifetime: api.aura.lifetime,
      auraFromPosts: api.aura.from_posts,
      auraFromComments: api.aura.from_comments,
      posts: api.counts.posts,
      followers: api.counts.followers,
      following: api.counts.following,
      isFollowing: api.viewer?.is_following ?? false,
      joined: joinedLabel(api.joined_at),
      topics: api.topics,
    },
    true,
  );
}

/* ---- media ---------------------------------------------------------------- */

function aspectOf(media: ApiMedia): Media['aspect'] {
  if (!media.width || !media.height) return media.kind === 'video' ? '16:9' : '4:5';
  const ratio = media.width / media.height;
  // Nearest of the three the design system lays out for.
  const candidates: [Media['aspect'], number][] = [
    ['1:1', 1],
    ['4:5', 0.8],
    ['16:9', 16 / 9],
  ];
  return candidates.reduce((best, entry) => (Math.abs(entry[1] - ratio) < Math.abs(best[1] - ratio) ? entry : best))[0];
}

function durationLabel(ms: number | null): string | undefined {
  if (!ms || ms <= 0) return undefined;
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * The API returns a bare storage key rather than a URL when no CDN base is
 * configured — correct for the contract, but not something a browser can fetch.
 * Treating it as a URL would render a broken image; ignoring it falls back to the
 * placeholder, which at least looks deliberate.
 */
function fetchableUrl(url: string | null): string | undefined {
  if (!url) return undefined;
  return /^(https?:|blob:|data:|\/)/.test(url) ? url : undefined;
}

export function toMedia(api: ApiMedia): Media {
  return {
    id: api.id,
    kind: api.kind,
    // Until processing finishes there is no URL; the gradient placeholder stands in,
    // which is exactly the "content processing status" state §10.5 asks for.
    url: fetchableUrl(api.url),
    seed: avatarSeed(api.id),
    alt: api.alt ?? '',
    aspect: aspectOf(api),
    glyph: api.kind === 'video' ? '▶' : '🖼️',
    duration: durationLabel(api.duration_ms),
  };
}

/* ---- posts ---------------------------------------------------------------- */

export function toPost(api: ApiPost): Post {
  const author = toAuthor(api.author);
  const [first] = api.media;

  return {
    id: api.id,
    authorId: author.id,
    createdAt: epoch(api.published_at ?? api.created_at),
    text: api.caption ?? '',
    media: first ? toMedia(first) : null,
    aura: api.aura,
    myAura: api.viewer_aura,
    comments: api.comment_count,
    topic: api.topic ?? '',
    reason: api.reason,
    // `processing` is the media pipeline still working; the UI already models that
    // as `pending`, with the same "not visible to everyone yet" copy.
    moderation: api.moderation === 'processing' ? 'pending' : api.moderation,
    canGiveAura: api.actions.can_give_aura,
    canComment: api.actions.can_comment,
    canReport: api.actions.can_report,
  };
}

/* ---- comments ------------------------------------------------------------- */

export function toComment(api: ApiComment): Comment {
  const author = toAuthor(api.author);
  return {
    id: api.id,
    postId: api.post_id,
    parentId: api.parent_id,
    authorId: author.id,
    createdAt: epoch(api.created_at),
    text: api.text,
    aura: api.aura,
    myAura: api.viewer_aura,
    replies: (api.replies ?? []).map(toComment),
    canGiveAura: api.actions.can_give_aura,
    canReport: api.actions.can_report,
  };
}

/* ---- notifications -------------------------------------------------------- */

/** Backend notification types collapse onto the four the Activity screen groups by. */
function notificationKind(type: string): NotificationKind {
  if (type.startsWith('aura')) return 'aura';
  if (type.includes('mention') || type.includes('comment') || type.includes('reply')) return 'mention';
  if (type.includes('follow')) return 'follow';
  return 'system';
}

/**
 * Notification copy is composed here rather than sent by the API: the wording is a
 * design decision (§10.8 grouping), and the payload carries the facts needed to
 * write any sentence the design later wants.
 *
 * This is the predicate only — "gave you +5 Aura." — because the row renders the
 * actor and the "and 2 others" itself, next to their avatar. Naming them here too
 * printed the name twice.
 */
function notificationBody(api: ApiNotification, kind: NotificationKind): string {
  const amount = Number(api.payload.amount ?? 0);

  switch (kind) {
    case 'aura':
      return `gave you ${amount > 0 ? `+${amount} ` : ''}Aura.`;
    case 'mention':
      return 'replied to you.';
    case 'follow':
      return 'started following you.';
    default:
      return typeof api.payload.message === 'string' ? api.payload.message : 'Something happened on your account.';
  }
}

export function toNotification(api: ApiNotification): AuraNotification {
  if (api.actor) toAuthor(api.actor);
  const kind = notificationKind(api.type);

  return {
    id: api.id,
    kind,
    actorId: api.actor?.id ?? null,
    groupCount: Math.max(1, api.group_count),
    amount: typeof api.payload.amount === 'number' ? api.payload.amount : undefined,
    body: notificationBody(api, kind),
    createdAt: epoch(api.created_at),
    read: api.read,
    // The API's href is API-shaped (`/posts/:id`); the app uses a hash router.
    href: api.href.startsWith('/') ? api.href.replace(/^\/posts\//, '/post/') : api.href,
  };
}
