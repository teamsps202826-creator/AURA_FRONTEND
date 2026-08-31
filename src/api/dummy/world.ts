/*
 * The dummy backend's data layer.
 *
 * This is the part that behaves like a database rather than like a fixture file:
 * nothing on screen is a stored number. Aura totals, follower counts, comment counts
 * and leaderboard ranks are all derived from three primitives — the ledger, the
 * follow set and the content tables — so an award given in the UI moves the post
 * total, the author's profile, their leaderboard rank and the recipient's Activity
 * feed at once, because those are four readings of the same fact.
 *
 * The world is seeded deterministically (one PRNG, one fixed seed), so two people
 * opening the prototype see the same numbers and can talk about them. It is then
 * persisted to localStorage, so a post you write survives a reload; clearing site
 * data reseeds from scratch.
 */

import { COMMENTS, POSTS, TRENDING, USERS } from './content';

/* ---- records --------------------------------------------------------------- */

export interface UserRecord {
  id: string;
  username: string;
  displayName: string;
  bio: string;
  email: string;
  topics: string[];
  joinedAt: string;
}

export interface MediaRecord {
  id: string;
  kind: 'image' | 'video';
  alt: string | null;
  width: number | null;
  height: number | null;
  durationMs: number | null;
  status: 'ready' | 'processing';
}

export interface PostRecord {
  id: string;
  authorId: string;
  topic: string;
  text: string;
  createdAt: number;
  mediaIds: string[];
  moderation: 'ok' | 'processing' | 'restricted';
  reason?: string;
}

export interface CommentRecord {
  id: string;
  postId: string;
  parentId: string | null;
  authorId: string;
  text: string;
  createdAt: number;
}

/** One award. The only place aura numbers come from. */
export interface LedgerEntry {
  targetType: 'post' | 'comment';
  targetId: string;
  giverId: string;
  amount: number;
  at: number;
}

export interface NotificationRecord {
  id: string;
  type: string;
  actorId: string | null;
  groupCount: number;
  entityType: string | null;
  entityId: string | null;
  payload: Record<string, unknown>;
  href: string;
  read: boolean;
  createdAt: number;
}

export interface World {
  version: number;
  /** The signed-in demo account's id. */
  meId: string;
  users: UserRecord[];
  posts: PostRecord[];
  comments: CommentRecord[];
  media: MediaRecord[];
  ledger: LedgerEntry[];
  /** `${followerId}>${followeeId}` */
  follows: string[];
  /** `${blockerId}>${blockedId}` */
  blocks: string[];
  notifications: NotificationRecord[];
  reports: { targetType: string; targetId: string; reasonCode: string; description?: string; at: number }[];
  /** Monotonic counters, so ids stay unique across a reload. */
  nextId: Record<string, number>;
}

/* ---- deterministic randomness ---------------------------------------------- */

/** mulberry32 — small, fast, and identical in every browser. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/* ---- seeding ---------------------------------------------------------------- */

const VERSION = 1;
const STORAGE_KEY = 'aura.dummy.v1';

function build(): World {
  const random = rng(0x4155_5241); // "AURA"
  const now = Date.now();
  const pick = <T>(list: T[]): T => list[Math.floor(random() * list.length)];

  const users: UserRecord[] = USERS.map((seed, index) => ({
    id: `u_${index + 1}`,
    username: seed.username,
    displayName: seed.displayName,
    bio: seed.bio,
    email: `${seed.username}@aura.local`,
    topics: seed.topics,
    joinedAt: new Date(now - seed.joinedMonthsAgo * 30 * DAY).toISOString(),
  }));
  const meId = users[0].id;

  const media: MediaRecord[] = [];
  const posts: PostRecord[] = POSTS.map((seed, index) => {
    const mediaIds: string[] = [];
    if (seed.media) {
      const id = `m_${media.length + 1}`;
      const [w, h] = seed.media.aspect === '1:1' ? [1200, 1200] : seed.media.aspect === '4:5' ? [1080, 1350] : [1920, 1080];
      media.push({
        id,
        kind: seed.media.kind,
        alt: seed.media.alt,
        width: w,
        height: h,
        durationMs: seed.media.seconds ? seed.media.seconds * 1000 : null,
        // A post still processing has media still processing — the two states are
        // the same fact, and letting them disagree would render a broken card.
        status: seed.moderation === 'processing' ? 'processing' : 'ready',
      });
      mediaIds.push(id);
    }
    return {
      id: `p_${index + 1}`,
      authorId: users[seed.author].id,
      topic: seed.topic,
      text: seed.text,
      createdAt: now - seed.hoursAgo * HOUR,
      mediaIds,
      moderation: seed.moderation ?? 'ok',
      reason: seed.reason,
    };
  });

  const comments: CommentRecord[] = [];
  COMMENTS.forEach((seed) => {
    const post = posts[seed.post];
    if (!post) return;
    const id = `c_${comments.length + 1}`;
    comments.push({
      id,
      postId: post.id,
      parentId: null,
      authorId: users[seed.author].id,
      text: seed.text,
      createdAt: now - seed.hoursAgo * HOUR,
    });
    (seed.replies ?? []).forEach((reply) => {
      comments.push({
        id: `c_${comments.length + 1}`,
        postId: post.id,
        parentId: id,
        authorId: users[reply.author].id,
        text: reply.text,
        createdAt: now - reply.hoursAgo * HOUR,
      });
    });
  });

  /*
   * Follows. Everyone follows a handful of people; the demo account follows enough
   * that the Following feed is not empty, and is followed by enough that its
   * profile has a plausible audience.
   */
  const follows = new Set<string>();
  users.forEach((user) => {
    const others = users.filter((other) => other.id !== user.id);
    const count = 3 + Math.floor(random() * 6);
    for (let i = 0; i < count; i += 1) follows.add(`${user.id}>${pick(others).id}`);
  });
  [1, 2, 3, 5, 7, 9, 10, 12].forEach((index) => follows.add(`${meId}>${users[index].id}`));
  users.slice(1).forEach((user) => {
    if (random() < 0.6) follows.add(`${user.id}>${meId}`);
  });

  /*
   * The ledger. Aura is weighted towards recent, unmoderated posts, which is what
   * makes the "current period" number on a profile differ from the lifetime one
   * instead of being a fixed fraction of it.
   */
  const ledger: LedgerEntry[] = [];
  const award = (targetType: 'post' | 'comment', targetId: string, authorId: string, createdAt: number, weight: number) => {
    const givers = users.filter((user) => user.id !== authorId);
    const count = Math.floor(random() * weight);
    for (let i = 0; i < count; i += 1) {
      const giver = pick(givers);
      if (ledger.some((entry) => entry.targetId === targetId && entry.giverId === giver.id)) continue;
      ledger.push({
        targetType,
        targetId,
        giverId: giver.id,
        amount: pick([1, 1, 1, 5, 5, 10]),
        // Awards land after the thing they are awarding and before now.
        at: createdAt + random() * Math.max(HOUR, now - createdAt),
      });
    }
  };

  posts.forEach((post) => award('post', post.id, post.authorId, post.createdAt, post.moderation === 'ok' ? 14 : 3));
  comments.forEach((comment) => award('comment', comment.id, comment.authorId, comment.createdAt, 7));

  /*
   * Notifications are derived from what actually happened rather than invented, so
   * tapping one always lands on content that exists (§10.8 deep links).
   */
  const notifications: NotificationRecord[] = [];
  const myPostIds = new Set(posts.filter((post) => post.authorId === meId).map((post) => post.id));
  const myCommentIds = new Set(comments.filter((comment) => comment.authorId === meId).map((comment) => comment.id));

  ledger
    .filter((entry) => (entry.targetType === 'post' ? myPostIds.has(entry.targetId) : myCommentIds.has(entry.targetId)))
    .forEach((entry) => {
      const postId = entry.targetType === 'post' ? entry.targetId : comments.find((c) => c.id === entry.targetId)?.postId;
      if (!postId) return;
      notifications.push({
        id: `n_${notifications.length + 1}`,
        type: 'aura_received',
        actorId: entry.giverId,
        groupCount: 1,
        entityType: entry.targetType,
        entityId: entry.targetId,
        payload: { amount: entry.amount },
        href: `/posts/${postId}`,
        read: entry.at < now - 2 * DAY,
        createdAt: entry.at,
      });
    });

  comments
    .filter((comment) => comment.parentId && myCommentIds.has(comment.parentId))
    .forEach((comment) => {
      notifications.push({
        id: `n_${notifications.length + 1}`,
        type: 'comment_reply',
        actorId: comment.authorId,
        groupCount: 1,
        entityType: 'comment',
        entityId: comment.id,
        payload: {},
        href: `/posts/${comment.postId}`,
        read: comment.createdAt < now - 2 * DAY,
        createdAt: comment.createdAt,
      });
    });

  [...follows]
    .filter((edge) => edge.endsWith(`>${meId}`))
    .forEach((edge, index) => {
      const actorId = edge.split('>')[0];
      notifications.push({
        id: `n_f${index + 1}`,
        type: 'follow',
        actorId,
        groupCount: 1,
        entityType: 'user',
        entityId: actorId,
        payload: {},
        href: `/profile/${actorId}`,
        read: index > 2,
        createdAt: now - (index + 1) * 9 * HOUR,
      });
    });

  notifications.push({
    id: 'n_sys1',
    type: 'system',
    actorId: null,
    groupCount: 1,
    entityType: null,
    entityId: null,
    payload: { message: 'Welcome to Aura. Aura is always positive — there is no way to take it away.' },
    href: '/settings',
    read: false,
    createdAt: now - 4 * HOUR,
  });

  return {
    version: VERSION,
    meId,
    users,
    posts,
    comments,
    media,
    ledger,
    follows: [...follows],
    blocks: [],
    notifications,
    reports: [],
    nextId: { u: users.length, p: posts.length, c: comments.length, m: media.length, n: notifications.length + 100 },
  };
}

/* ---- persistence ------------------------------------------------------------ */

function load(): World {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as World;
      // A world written by an older build is discarded rather than migrated. This
      // is a prototype's data; reseeding is the correct answer, and a half-migrated
      // world would fail in ways that look like app bugs.
      if (parsed?.version === VERSION && Array.isArray(parsed.users)) return parsed;
    }
  } catch {
    /* Unreadable or private mode — fall through and seed fresh. */
  }
  const fresh = build();
  save(fresh);
  return fresh;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function save(next: World): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* Quota or private mode: the session still works, it just forgets on reload. */
  }
}

export const world: World = load();

/** Writes are frequent and small; one debounced serialise is plenty. */
export function commit(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => save(world), 250);
}

/** Throw the world away and reseed. Exposed through Settings. */
export function reseed(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* Nothing to remove. */
  }
}

export function nextId(prefix: 'u' | 'p' | 'c' | 'm' | 'n'): string {
  world.nextId[prefix] = (world.nextId[prefix] ?? 0) + 1;
  return `${prefix}_${world.nextId[prefix]}`;
}

/* ---- derived reads ----------------------------------------------------------- */

export const userById = (id: string): UserRecord | undefined => world.users.find((user) => user.id === id);

export const userByUsername = (username: string): UserRecord | undefined =>
  world.users.find((user) => user.username.toLowerCase() === username.toLowerCase());

export const postById = (id: string): PostRecord | undefined => world.posts.find((post) => post.id === id);

export const commentById = (id: string): CommentRecord | undefined => world.comments.find((c) => c.id === id);

export const mediaById = (id: string): MediaRecord | undefined => world.media.find((m) => m.id === id);

export const isFollowing = (followerId: string, followeeId: string): boolean =>
  world.follows.includes(`${followerId}>${followeeId}`);

export const isBlocked = (blockerId: string, blockedId: string): boolean =>
  world.blocks.includes(`${blockerId}>${blockedId}`);

export const followerCount = (id: string): number => world.follows.filter((edge) => edge.endsWith(`>${id}`)).length;

export const followingCount = (id: string): number => world.follows.filter((edge) => edge.startsWith(`${id}>`)).length;

export const postCount = (id: string): number => world.posts.filter((post) => post.authorId === id).length;

export const commentCount = (postId: string): number => world.comments.filter((c) => c.postId === postId).length;

/** Aura on one post or comment, and how much of it came from one viewer. */
export function auraOn(targetType: 'post' | 'comment', targetId: string, viewerId?: string) {
  let total = 0;
  let viewer = 0;
  for (const entry of world.ledger) {
    if (entry.targetType !== targetType || entry.targetId !== targetId) continue;
    total += entry.amount;
    if (viewerId && entry.giverId === viewerId) viewer += entry.amount;
  }
  return { total, viewer };
}

const PERIOD_MS: Record<string, number> = { daily: DAY, weekly: 7 * DAY, all_time: Number.POSITIVE_INFINITY };

/**
 * A user's reputation, split the way §10.10 requires — posts and comments kept
 * apart, never collapsed into one number that reads as personal worth.
 */
export function auraFor(userId: string, period: keyof typeof PERIOD_MS | 'weekly' = 'weekly') {
  const mine = new Map<string, 'post' | 'comment'>();
  world.posts.forEach((post) => post.authorId === userId && mine.set(post.id, 'post'));
  world.comments.forEach((comment) => comment.authorId === userId && mine.set(comment.id, 'comment'));

  const cutoff = Date.now() - (PERIOD_MS[period] ?? PERIOD_MS.weekly);
  let fromPosts = 0;
  let fromComments = 0;
  let current = 0;

  for (const entry of world.ledger) {
    if (mine.get(entry.targetId) !== entry.targetType) continue;
    if (entry.targetType === 'post') fromPosts += entry.amount;
    else fromComments += entry.amount;
    if (entry.at >= cutoff) current += entry.amount;
  }

  const lifetime = fromPosts + fromComments;
  return {
    current,
    lifetime,
    from_posts: fromPosts,
    from_comments: fromComments,
    // Aura per day over the period, which is what makes "rising" mean something.
    velocity: Math.round((current / 7) * 10) / 10,
    level: Math.max(1, Math.floor(Math.log2(lifetime + 1))),
  };
}

/** Topic counts for Explore, ordered by how much is actually posted under each. */
export function trendingTopics(): { topic: string; posts: number }[] {
  const counts = new Map<string, number>();
  world.posts.forEach((post) => {
    if (post.moderation !== 'ok') return;
    counts.set(post.topic, (counts.get(post.topic) ?? 0) + 1);
  });
  return TRENDING.map((topic) => ({ topic, posts: counts.get(topic) ?? 0 }))
    .filter((entry) => entry.posts > 0)
    .sort((a, b) => b.posts - a.posts);
}

/** A post is "rising" when most of its aura arrived in the last day. */
export function isRising(postId: string): boolean {
  const cutoff = Date.now() - DAY;
  let recent = 0;
  let total = 0;
  for (const entry of world.ledger) {
    if (entry.targetType !== 'post' || entry.targetId !== postId) continue;
    total += entry.amount;
    if (entry.at >= cutoff) recent += entry.amount;
  }
  return total > 0 && recent / total > 0.6;
}
