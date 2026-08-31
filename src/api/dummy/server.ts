/*
 * The dummy backend.
 *
 * A fetch-compatible implementation of the Document 05 contract, running in the tab.
 * It is installed underneath `http.ts` rather than replacing `client.ts`, which
 * matters more than it sounds: envelopes, error codes, coarse-code mapping, product
 * copy, retry policy, single-flight token refresh and idempotency keys are all the
 * real implementation, exercised for real. Only the bytes on the wire are invented.
 *
 * Consequences worth stating, because they are the reason for the shape:
 *
 *   It answers with a genuine `Response`, so nothing in the transport is stubbed or
 *   monkey-patched, and switching to the live API changes one environment variable
 *   and no code.
 *
 *   Errors are real HTTP errors. Giving Aura to your own post returns 422
 *   NOT_ELIGIBLE, and the screen shows the copy the live backend would trigger,
 *   rather than a happy path that hides the branch.
 *
 *   Idempotency keys are honoured. Replaying a key returns the first response
 *   instead of awarding twice, which is exactly what the retry loop above depends on.
 */

import {
  auraFor,
  auraOn,
  commentById,
  commentCount,
  commit,
  followerCount,
  followingCount,
  isBlocked,
  isFollowing,
  isRising,
  mediaById,
  nextId,
  postById,
  postCount,
  trendingTopics,
  userById,
  userByUsername,
  world,
  type CommentRecord,
  type MediaRecord,
  type NotificationRecord,
  type PostRecord,
  type UserRecord,
} from './world';

/* ---- envelopes -------------------------------------------------------------- */

const requestId = () => `req_${Math.random().toString(36).slice(2, 12)}`;

interface Pagination {
  next_cursor: string | null;
  has_more: boolean;
}

function ok(data: unknown, extra: { pagination?: Pagination } = {}, status = 200): Response {
  return json(
    { data, meta: { request_id: requestId(), timestamp: new Date().toISOString(), ...extra } },
    status,
  );
}

/**
 * The contract's error body. `retryable` is part of it because the client's retry
 * loop reads it — a 409 on an idempotency race is worth repeating, a 422 never is.
 */
function fail(status: number, code: string, message: string, details?: { field: string; code: string; message: string }[]): Response {
  return json({ error: { code, message, retryable: status >= 500 || status === 429, request_id: requestId(), details: details ?? [] } }, status);
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Request-ID': requestId() },
  });
}

/* ---- serialisers ------------------------------------------------------------- */

const author = (user: UserRecord) => ({
  id: user.id,
  username: user.username,
  display_name: user.displayName,
  avatar_url: null,
});

function apiUser(user: UserRecord, viewerId: string | null) {
  return {
    ...author(user),
    bio: user.bio,
    aura: auraFor(user.id),
    counts: { posts: postCount(user.id), followers: followerCount(user.id), following: followingCount(user.id) },
    topics: user.topics,
    joined_at: user.joinedAt,
    viewer: viewerId
      ? {
          is_self: viewerId === user.id,
          is_following: isFollowing(viewerId, user.id),
          is_followed_by: isFollowing(user.id, viewerId),
          is_muted: isBlocked(viewerId, user.id),
        }
      : undefined,
  };
}

const apiMe = (user: UserRecord) => ({
  ...apiUser(user, user.id),
  email: user.email,
  role: 'user',
  status: 'active',
  email_verified: true,
});

const apiMedia = (media: MediaRecord) => ({
  id: media.id,
  kind: media.kind,
  // No URL, ever: the design system draws a deterministic gradient from the id, so
  // the prototype needs no image hosting and no network fetch to look finished.
  url: null,
  alt: media.alt,
  width: media.width,
  height: media.height,
  duration_ms: media.durationMs,
  status: media.status,
});

function apiPost(post: PostRecord, viewerId: string | null) {
  const writer = userById(post.authorId)!;
  const { total, viewer } = auraOn('post', post.id, viewerId ?? undefined);
  const mine = viewerId === post.authorId;

  return {
    id: post.id,
    author: author(writer),
    post_type: post.mediaIds.length ? (mediaById(post.mediaIds[0])?.kind ?? 'text') : 'text',
    caption: post.text,
    topic: post.topic,
    media: post.mediaIds.map((id) => mediaById(id)).filter((m): m is MediaRecord => Boolean(m)).map(apiMedia),
    aura: total,
    viewer_aura: viewer,
    comment_count: commentCount(post.id),
    created_at: new Date(post.createdAt).toISOString(),
    published_at: new Date(post.createdAt).toISOString(),
    moderation: post.moderation,
    reason: post.reason,
    /*
     * Eligibility is decided here, once, and shipped to the client — which is the
     * whole point of §10.4's actions block. Self-award, restricted content and
     * blocked authors are three different reasons the button is unavailable, and
     * the card should not have to know which.
     */
    actions: {
      can_edit: mine,
      can_delete: mine,
      can_give_aura: Boolean(viewerId) && !mine && post.moderation === 'ok',
      can_comment: Boolean(viewerId) && post.moderation === 'ok',
      can_report: Boolean(viewerId) && !mine,
    },
  };
}

/** Explicitly typed because it recurses one level into its own replies. */
interface ApiCommentOut {
  id: string;
  post_id: string;
  parent_id: string | null;
  author: ReturnType<typeof author>;
  text: string;
  aura: number;
  viewer_aura: number;
  reply_count: number;
  created_at: string;
  edited_at: string | null;
  replies?: ApiCommentOut[];
  actions: { can_edit: boolean; can_delete: boolean; can_give_aura: boolean; can_report: boolean };
}

function apiComment(comment: CommentRecord, viewerId: string | null, withReplies = true): ApiCommentOut {
  const writer = userById(comment.authorId)!;
  const { total, viewer } = auraOn('comment', comment.id, viewerId ?? undefined);
  const replies = world.comments.filter((c) => c.parentId === comment.id);
  const mine = viewerId === comment.authorId;

  return {
    id: comment.id,
    post_id: comment.postId,
    parent_id: comment.parentId,
    author: author(writer),
    text: comment.text,
    aura: total,
    viewer_aura: viewer,
    reply_count: replies.length,
    created_at: new Date(comment.createdAt).toISOString(),
    edited_at: null,
    replies: withReplies ? replies.map((reply) => apiComment(reply, viewerId, false)) : undefined,
    actions: {
      can_edit: mine,
      can_delete: mine,
      can_give_aura: Boolean(viewerId) && !mine,
      can_report: Boolean(viewerId) && !mine,
    },
  };
}

const apiNotification = (row: NotificationRecord) => ({
  id: row.id,
  type: row.type,
  actor: row.actorId ? author(userById(row.actorId)!) : null,
  group_count: row.groupCount,
  entity: { type: row.entityType, id: row.entityId },
  payload: row.payload,
  href: row.href,
  read: row.read,
  created_at: new Date(row.createdAt).toISOString(),
});

/* ---- sessions ---------------------------------------------------------------- */

const SESSION_KEY = 'aura.dummy.sessions.v1';
const ACCESS_TTL_MS = 15 * 60_000;

/**
 * Refresh tokens rotate, and the family is revoked if a consumed one is replayed —
 * the behaviour §7.3 describes and the single-flight refresh in `http.ts` exists to
 * avoid tripping. Modelling it here means that design is actually exercised rather
 * than assumed.
 */
type Families = Record<string, string>;

function families(): Families {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) ?? '{}') as Families;
  } catch {
    return {};
  }
}

function setFamily(userId: string, token: string | null): void {
  const all = families();
  if (token) all[userId] = token;
  else delete all[userId];
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(all));
  } catch {
    /* Private mode: sessions simply do not survive a reload. */
  }
}

let tokenCounter = 0;

/*
 * Tokens are dot-separated, not underscore-separated: record ids already contain an
 * underscore (`u_1`), so splitting on one would tear the id in half.
 */
function issue(user: UserRecord) {
  tokenCounter += 1;
  const refresh = `rt.${user.id}.${Date.now().toString(36)}.${tokenCounter}`;
  setFamily(user.id, refresh);
  return {
    // Self-describing, so a token minted before a reload still verifies after one.
    access_token: `at.${user.id}.${Date.now() + ACCESS_TTL_MS}.${tokenCounter}`,
    refresh_token: refresh,
    expires_in: ACCESS_TTL_MS / 1000,
    session_id: `sess.${user.id}.${tokenCounter}`,
  };
}

/** Returns the signed-in user, or null when the token is absent, malformed or expired. */
function viewerFrom(headers: Headers): UserRecord | null {
  const header = headers.get('Authorization');
  if (!header?.startsWith('Bearer ')) return null;
  const [prefix, userId, expiresAt] = header.slice(7).split('.');
  if (prefix !== 'at' || !userId || Number(expiresAt) < Date.now()) return null;
  return userById(userId) ?? null;
}

/* ---- helpers ----------------------------------------------------------------- */

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Enough latency that skeletons and disabled states are visible, not enough to annoy. */
const latency = (method: string) =>
  method === 'GET' ? 140 + Math.random() * 180 : 220 + Math.random() * 300;

const encodeCursor = (offset: number) => btoa(`o:${offset}`);

function decodeCursor(cursor: string | null): number {
  if (!cursor) return 0;
  try {
    const [, offset] = atob(cursor).split(':');
    return Number.isFinite(Number(offset)) ? Number(offset) : 0;
  } catch {
    return 0;
  }
}

function paginate<T>(items: T[], cursor: string | null, limit: number) {
  const start = decodeCursor(cursor);
  const page = items.slice(start, start + limit);
  const end = start + page.length;
  const hasMore = end < items.length;
  return { page, pagination: { next_cursor: hasMore ? encodeCursor(end) : null, has_more: hasMore } };
}

/** Content from someone the viewer blocked never appears in a list. */
const visible = (post: PostRecord, viewerId: string) => !isBlocked(viewerId, post.authorId);

function notify(row: Omit<NotificationRecord, 'id' | 'read' | 'createdAt'>): void {
  world.notifications.push({ ...row, id: nextId('n'), read: false, createdAt: Date.now() });
}

/**
 * §10.8 grouping, applied at read time so a new award folds into an existing row
 * rather than pushing a near-duplicate above it.
 */
function groupedNotifications(userId: string): NotificationRecord[] {
  const rows = world.notifications.filter((row) => row.actorId !== userId).sort((a, b) => b.createdAt - a.createdAt);
  const grouped: NotificationRecord[] = [];
  const index = new Map<string, number>();

  for (const row of rows) {
    const key = `${row.type}:${row.entityType}:${row.entityId}`;
    const at = index.get(key);
    if (at === undefined || row.type === 'system') {
      index.set(key, grouped.length);
      grouped.push({ ...row });
      continue;
    }
    const head = grouped[at];
    head.groupCount += 1;
    head.payload = { ...head.payload, amount: Number(head.payload.amount ?? 0) + Number(row.payload.amount ?? 0) };
    // A group is unread if anything in it is: the row is one thing to catch up on.
    head.read = head.read && row.read;
  }
  return grouped;
}

/* ---- idempotency -------------------------------------------------------------- */

/*
 * Key → the first response it produced. In memory only: the window that matters is
 * a retry seconds later, and a key surviving a reload would make a genuinely new
 * action look like a replay.
 */
const honoured = new Map<string, { status: number; body: string }>();

async function remember(key: string | null, produce: () => Response | Promise<Response>): Promise<Response> {
  if (!key) return produce();
  const seen = honoured.get(key);
  if (seen) return json(JSON.parse(seen.body), seen.status);

  const response = await produce();
  const body = await response.clone().text();
  // Only successes are recorded. Replaying a key after a failure must be allowed to
  // actually retry, which is the entire reason the client keeps the key on failure.
  if (response.ok) honoured.set(key, { status: response.status, body });
  return response;
}

/* ---- routing ------------------------------------------------------------------ */

interface Ctx {
  method: string;
  path: string;
  query: URLSearchParams;
  body: Record<string, unknown>;
  viewer: UserRecord | null;
  idempotencyKey: string | null;
}

const AUTH_REQUIRED = () => fail(401, 'AUTH_REQUIRED', 'Authentication is required for this endpoint.');
const NOT_FOUND = () => fail(404, 'RESOURCE_NOT_FOUND', 'That resource does not exist.');

/** Anything not listed here needs a session. */
const ANONYMOUS = ['/auth/register', '/auth/login', '/auth/refresh'];

export async function handle(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(raw, location.origin);
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  // API_BASE is stripped so routes read as the contract writes them.
  const path = url.pathname.replace(/^.*\/api\/v1/, '') || '/';

  await sleep(latency(method));

  let body: Record<string, unknown> = {};
  if (typeof init.body === 'string' && init.body) {
    try {
      body = JSON.parse(init.body) as Record<string, unknown>;
    } catch {
      return fail(400, 'VALIDATION_ERROR', 'Request body was not valid JSON.');
    }
  }

  const ctx: Ctx = {
    method,
    path,
    query: url.searchParams,
    body,
    viewer: viewerFrom(headers),
    idempotencyKey: headers.get('Idempotency-Key'),
  };

  if (!ANONYMOUS.includes(path) && !ctx.viewer) return AUTH_REQUIRED();

  try {
    const response = await route(ctx);
    commit();
    return response;
  } catch (error) {
    // A bug in here should look like a server fault, not a network failure, so it
    // surfaces through the same 500 path a real one would.
    return fail(500, 'INTERNAL_ERROR', (error as Error)?.message ?? 'Something went wrong.');
  }
}

async function route(ctx: Ctx): Promise<Response> {
  const { method, path } = ctx;
  const segments = path.split('/').filter(Boolean);

  /* -- auth -- */
  if (path === '/auth/register' && method === 'POST') return register(ctx);
  if (path === '/auth/login' && method === 'POST') return login(ctx);
  if (path === '/auth/refresh' && method === 'POST') return refresh(ctx);
  if (path === '/auth/logout' && method === 'POST') {
    setFamily(ctx.viewer!.id, null);
    return ok(null, {}, 200);
  }

  /* -- me -- */
  if (path === '/users/me' && method === 'GET') return ok(apiMe(ctx.viewer!));
  if (path === '/users/me' && method === 'PATCH') return updateMe(ctx);

  /* -- users -- */
  if (segments[0] === 'users' && segments[1] === 'by-username' && method === 'GET') {
    const user = userByUsername(decodeURIComponent(segments[2] ?? ''));
    return user ? ok(apiUser(user, ctx.viewer!.id)) : NOT_FOUND();
  }
  if (segments[0] === 'users' && segments.length === 2 && method === 'GET') {
    const user = userById(segments[1]);
    return user ? ok(apiUser(user, ctx.viewer!.id)) : NOT_FOUND();
  }
  if (segments[0] === 'users' && segments[2] === 'follow') return follow(ctx, segments[1], method);
  if (segments[0] === 'users' && segments[2] === 'block' && method === 'POST') return block(ctx, segments[1]);
  if (segments[0] === 'users' && segments[2] === 'posts' && method === 'GET') return userPosts(ctx, segments[1]);

  /* -- feed and posts -- */
  if (path === '/feed' && method === 'GET') return feed(ctx);
  if (path === '/posts' && method === 'POST') return remember(ctx.idempotencyKey, () => createPost(ctx));
  if (segments[0] === 'posts' && segments[2] === 'comments' && method === 'GET') return comments(ctx, segments[1]);
  if (segments[0] === 'posts' && segments[2] === 'comments' && method === 'POST')
    return remember(ctx.idempotencyKey, () => createComment(ctx, segments[1], null));
  if (segments[0] === 'posts' && segments.length === 2 && method === 'GET') {
    const post = postById(segments[1]);
    return post ? ok(apiPost(post, ctx.viewer!.id)) : NOT_FOUND();
  }
  if (segments[0] === 'comments' && segments[2] === 'replies' && method === 'POST') {
    const parent = commentById(segments[1]);
    if (!parent) return NOT_FOUND();
    return remember(ctx.idempotencyKey, () => createComment(ctx, parent.postId, parent.id));
  }

  /* -- media -- */
  if (path === '/media/upload-init' && method === 'POST') return uploadInit(ctx);
  if (segments[0] === 'media' && segments[2] === 'complete' && method === 'POST') return uploadComplete(ctx, segments[1]);
  if (segments[0] === 'media' && segments[2] === 'alt-text' && method === 'PATCH') return setAltText(ctx, segments[1]);

  /* -- aura -- */
  if (path === '/aura' && method === 'POST') return remember(ctx.idempotencyKey, () => giveAura(ctx));

  /* -- notifications -- */
  if (path === '/notifications' && method === 'GET') return notifications(ctx);
  if (path === '/notifications/unread-count' && method === 'GET')
    return ok({ unread_count: groupedNotifications(ctx.viewer!.id).filter((row) => !row.read).length });
  if (path === '/notifications/read-all' && method === 'POST') {
    world.notifications.forEach((row) => (row.read = true));
    return ok(null);
  }
  if (segments[0] === 'notifications' && segments[2] === 'read' && method === 'POST') {
    // The id may name a grouped row, so every notification folded into it is marked.
    const head = world.notifications.find((row) => row.id === segments[1]);
    if (head) {
      world.notifications
        .filter((row) => row.type === head.type && row.entityId === head.entityId && row.entityType === head.entityType)
        .forEach((row) => (row.read = true));
    }
    return ok(null);
  }

  /* -- discovery -- */
  if (path === '/discover' && method === 'GET') return ctx.query.get('q') ? search(ctx) : discover(ctx);
  if (path === '/leaderboard' && method === 'GET') return leaderboard(ctx);

  /* -- safety -- */
  if (path === '/reports' && method === 'POST') return remember(ctx.idempotencyKey, () => report(ctx));

  return NOT_FOUND();
}

/* ---- handlers ------------------------------------------------------------------ */

function register(ctx: Ctx): Response {
  const email = String(ctx.body.email ?? '').trim().toLowerCase();
  const username = String(ctx.body.username ?? '').trim();
  const password = String(ctx.body.password ?? '');

  const details: { field: string; code: string; message: string }[] = [];
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) details.push({ field: 'email', code: 'INVALID', message: 'Enter a valid email address.' });
  if (username.length < 3) details.push({ field: 'username', code: 'TOO_SHORT', message: 'Usernames are at least 3 characters.' });
  if (password.length < 12) details.push({ field: 'password', code: 'TOO_SHORT', message: 'Use at least 12 characters.' });
  if (details.length) return fail(422, 'VALIDATION_ERROR', 'Some fields need attention.', details);

  if (userByUsername(username)) {
    return fail(409, 'CONFLICT', 'That username is taken.', [{ field: 'username', code: 'TAKEN', message: 'That username is taken.' }]);
  }

  const user: UserRecord = {
    id: nextId('u'),
    username,
    displayName: username,
    bio: '',
    email,
    topics: [],
    joinedAt: new Date().toISOString(),
  };
  world.users.push(user);
  // A brand new account follows nobody and has no Aura. That is the empty state
  // §10.3 and §10.9 are designed around, and it should be reachable on purpose.
  return ok({ user: apiMe(user), session: issue(user) }, {}, 201);
}

function login(ctx: Ctx): Response {
  const identifier = String(ctx.body.identifier ?? '').trim().toLowerCase();
  const user = world.users.find((u) => u.username.toLowerCase() === identifier || u.email.toLowerCase() === identifier);

  // Deliberately one message for both "no such account" and "wrong password" — the
  // Auth screen's copy promises no account enumeration, and the backend has to keep
  // that promise or the promise is decorative.
  if (!user || !String(ctx.body.password ?? '')) {
    return fail(401, 'AUTH_INVALID', 'That email or password is not right.');
  }
  return ok({ user: apiMe(user), session: issue(user) });
}

function refresh(ctx: Ctx): Response {
  const token = String(ctx.body.refresh_token ?? '');
  const [prefix, userId] = token.split('.');
  const user = prefix === 'rt' && userId ? userById(userId) : undefined;
  if (!user) return fail(401, 'AUTH_INVALID', 'That session is no longer valid.');

  if (families()[user.id] !== token) {
    // A consumed token has been presented again: either a replay or a race. Revoke
    // the family rather than guessing which.
    setFamily(user.id, null);
    return fail(401, 'AUTH_INVALID', 'That session was ended for security. Log in again.');
  }
  return ok({ user: { id: user.id }, session: issue(user) });
}

function updateMe(ctx: Ctx): Response {
  const me = ctx.viewer!;
  if (ctx.body.display_name !== undefined) me.displayName = String(ctx.body.display_name).slice(0, 50);
  if (ctx.body.bio !== undefined) me.bio = String(ctx.body.bio).slice(0, 300);
  return ok(apiMe(me));
}

function follow(ctx: Ctx, targetId: string, method: string): Response {
  const target = userById(targetId);
  if (!target) return NOT_FOUND();
  if (target.id === ctx.viewer!.id) return fail(422, 'NOT_ELIGIBLE', 'You cannot follow yourself.');

  const edge = `${ctx.viewer!.id}>${target.id}`;
  if (method === 'POST' && !world.follows.includes(edge)) world.follows.push(edge);
  if (method === 'DELETE') world.follows = world.follows.filter((e) => e !== edge);
  return ok(null);
}

function block(ctx: Ctx, targetId: string): Response {
  const target = userById(targetId);
  if (!target) return NOT_FOUND();

  const me = ctx.viewer!.id;
  if (!world.blocks.includes(`${me}>${target.id}`)) world.blocks.push(`${me}>${target.id}`);
  // Blocking severs the relationship in both directions; leaving a follow edge
  // behind would keep their posts arriving in Following.
  world.follows = world.follows.filter((edge) => edge !== `${me}>${target.id}` && edge !== `${target.id}>${me}`);
  return ok({ blocked: true });
}

function userPosts(ctx: Ctx, userId: string): Response {
  if (!userById(userId)) return NOT_FOUND();
  const limit = Number(ctx.query.get('limit') ?? 20);
  const posts = world.posts
    .filter((post) => post.authorId === userId && visible(post, ctx.viewer!.id))
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, limit);
  return ok(posts.map((post) => apiPost(post, ctx.viewer!.id)));
}

/**
 * Ranking. For You is recency decayed against earned Aura, so a good post from
 * yesterday can outrank a thin one from an hour ago — the contribution-first
 * ordering the product is about. Following is strictly chronological, because a
 * feed you curated yourself should not be reordered underneath you.
 */
function feed(ctx: Ctx): Response {
  const me = ctx.viewer!.id;
  const surface = ctx.query.get('surface') ?? 'for_you';
  const limit = Number(ctx.query.get('limit') ?? 10);

  let posts = world.posts.filter((post) => visible(post, me));

  if (surface === 'following') {
    posts = posts.filter((post) => isFollowing(me, post.authorId) || post.authorId === me);
    posts.sort((a, b) => b.createdAt - a.createdAt);
  } else {
    const now = Date.now();
    const score = (post: PostRecord) => {
      const hours = (now - post.createdAt) / 3_600_000;
      return (auraOn('post', post.id).total + 1) / Math.pow(hours + 2, 1.3);
    };
    posts.sort((a, b) => score(b) - score(a));
  }

  /*
   * The reason belongs to the feed, not to the post (§10.4 item 5). On Following
   * there is only ever one true answer — you follow them — so the seeded For You
   * reason is deliberately not allowed to leak across and claim otherwise.
   */
  const reasonFor = (post: PostRecord): string | undefined => {
    if (post.authorId === me) return 'Your post';
    if (surface === 'following') return `Because you follow ${userById(post.authorId)!.displayName.split(' ')[0]}`;
    if (post.reason) return post.reason;
    return isRising(post.id) ? `Rising in #${post.topic}` : undefined;
  };

  const { page, pagination } = paginate(posts, ctx.query.get('cursor'), limit);
  return ok(
    page.map((post) => ({ ...apiPost(post, me), reason: reasonFor(post) })),
    { pagination },
  );
}

function createPost(ctx: Ctx): Response {
  const caption = String(ctx.body.caption ?? '').trim();
  const mediaIds = Array.isArray(ctx.body.media_ids) ? (ctx.body.media_ids as string[]) : [];

  if (!caption && !mediaIds.length) {
    return fail(422, 'VALIDATION_ERROR', 'A post needs text or media.', [
      { field: 'caption', code: 'REQUIRED', message: 'Write something, or attach an image.' },
    ]);
  }
  if (caption.length > 2000) {
    return fail(422, 'VALIDATION_ERROR', 'That post is too long.', [
      { field: 'caption', code: 'TOO_LONG', message: 'Posts are up to 2000 characters.' },
    ]);
  }

  const post: PostRecord = {
    id: nextId('p'),
    authorId: ctx.viewer!.id,
    // Topic from the first hashtag, so a new post can appear under Explore.
    topic: (caption.match(/#([a-z0-9_]+)/i)?.[1] ?? 'general').toLowerCase(),
    text: caption,
    createdAt: Date.now(),
    mediaIds: mediaIds.filter((id) => mediaById(id)),
    moderation: 'ok',
  };
  world.posts.unshift(post);
  return ok(apiPost(post, ctx.viewer!.id), {}, 201);
}

function comments(ctx: Ctx, postId: string): Response {
  if (!postById(postId)) return NOT_FOUND();
  const me = ctx.viewer!.id;
  const sort = ctx.query.get('sort') ?? 'top';

  const roots = world.comments.filter((c) => c.postId === postId && !c.parentId && !isBlocked(me, c.authorId));
  roots.sort((a, b) =>
    sort === 'top'
      ? auraOn('comment', b.id).total - auraOn('comment', a.id).total || b.createdAt - a.createdAt
      : b.createdAt - a.createdAt,
  );
  return ok(roots.map((comment) => apiComment(comment, me)));
}

function createComment(ctx: Ctx, postId: string, parentId: string | null): Response {
  const post = postById(postId);
  if (!post) return NOT_FOUND();
  if (post.moderation !== 'ok') return fail(422, 'CONTENT_RESTRICTED', 'This post is not open for comments.');

  const text = String(ctx.body.text ?? '').trim();
  if (!text) {
    return fail(422, 'VALIDATION_ERROR', 'A comment needs text.', [{ field: 'text', code: 'REQUIRED', message: 'Write something first.' }]);
  }

  const comment: CommentRecord = {
    id: nextId('c'),
    postId,
    parentId,
    authorId: ctx.viewer!.id,
    text: text.slice(0, 1000),
    createdAt: Date.now(),
  };
  world.comments.push(comment);

  const recipient = parentId ? commentById(parentId)?.authorId : post.authorId;
  if (recipient && recipient !== ctx.viewer!.id) {
    notify({
      type: parentId ? 'comment_reply' : 'post_comment',
      actorId: ctx.viewer!.id,
      groupCount: 1,
      entityType: 'comment',
      entityId: comment.id,
      payload: {},
      href: `/posts/${postId}`,
    });
  }
  return ok(apiComment(comment, ctx.viewer!.id), {}, 201);
}

/** Aura. The one endpoint where getting it wrong twice actually costs something. */
function giveAura(ctx: Ctx): Response {
  const targetType = ctx.body.target_type === 'comment' ? 'comment' : 'post';
  const targetId = String(ctx.body.target_id ?? '');
  const amount = Number(ctx.body.amount ?? 0);

  if (![1, 5, 10].includes(amount)) {
    return fail(422, 'VALIDATION_ERROR', 'Aura is given in ones, fives or tens.', [
      { field: 'amount', code: 'INVALID', message: 'Choose +1, +5 or +10.' },
    ]);
  }

  const target = targetType === 'post' ? postById(targetId) : commentById(targetId);
  if (!target) return NOT_FOUND();
  if (target.authorId === ctx.viewer!.id) return fail(422, 'NOT_ELIGIBLE', 'You cannot give Aura to your own contribution.');
  if (targetType === 'post' && (target as PostRecord).moderation !== 'ok') {
    return fail(422, 'CONTENT_RESTRICTED', 'This content is not eligible right now.');
  }

  world.ledger.push({ targetType, targetId, giverId: ctx.viewer!.id, amount, at: Date.now() });

  notify({
    type: 'aura_received',
    actorId: ctx.viewer!.id,
    groupCount: 1,
    entityType: targetType,
    entityId: targetId,
    payload: { amount },
    href: `/posts/${targetType === 'post' ? targetId : (target as CommentRecord).postId}`,
  });

  const { total, viewer } = auraOn(targetType, targetId, ctx.viewer!.id);
  return ok({ target_totals: { aura: total, viewer_aura: viewer } });
}

function notifications(ctx: Ctx): Response {
  const limit = Number(ctx.query.get('limit') ?? 30);
  return ok(groupedNotifications(ctx.viewer!.id).slice(0, limit).map(apiNotification));
}

function discover(ctx: Ctx): Response {
  const me = ctx.viewer!.id;
  const posts = world.posts.filter((post) => post.moderation === 'ok' && visible(post, me));

  const rising = [...world.users]
    .filter((user) => user.id !== me)
    .sort((a, b) => auraFor(b.id).current - auraFor(a.id).current)
    .slice(0, 5);

  const topComments = [...world.comments]
    .filter((comment) => !isBlocked(me, comment.authorId))
    .sort((a, b) => auraOn('comment', b.id).total - auraOn('comment', a.id).total)
    .slice(0, 5);

  const popular = [...posts].sort((a, b) => auraOn('post', b.id).total - auraOn('post', a.id).total).slice(0, 8);

  return ok({
    trending: trendingTopics(),
    rising: rising.map((user) => apiUser(user, me)),
    top_comments: topComments.map((comment) => apiComment(comment, me, false)),
    popular: popular.map((post) => apiPost(post, me)),
  });
}

function search(ctx: Ctx): Response {
  const me = ctx.viewer!.id;
  const term = (ctx.query.get('q') ?? '').trim().toLowerCase().replace(/^#/, '');
  const limit = Number(ctx.query.get('limit') ?? 20);
  if (term.length < 2) return ok({ users: [], posts: [] });

  const users = world.users.filter((user) =>
    [user.username, user.displayName, user.bio].some((field) => field.toLowerCase().includes(term)),
  );
  const posts = world.posts.filter(
    (post) => visible(post, me) && (post.text.toLowerCase().includes(term) || post.topic.toLowerCase().includes(term)),
  );

  return ok({
    users: users.slice(0, limit).map((user) => apiUser(user, me)),
    posts: posts
      .sort((a, b) => auraOn('post', b.id).total - auraOn('post', a.id).total)
      .slice(0, limit)
      .map((post) => apiPost(post, me)),
  });
}

function leaderboard(ctx: Ctx): Response {
  const period = (ctx.query.get('period') ?? 'weekly') as 'daily' | 'weekly' | 'all_time';
  const rows = world.users
    .map((user) => {
      const aura = auraFor(user.id, period);
      return {
        user,
        aura: period === 'all_time' ? aura.lifetime : aura.current,
        // The category is what they actually earned it for, not a self-declared tag.
        category: topTopic(user.id) ?? user.topics[0] ?? 'general',
      };
    })
    .filter((row) => row.aura > 0)
    .sort((a, b) => b.aura - a.aura);

  return ok(rows.map((row, index) => ({ rank: index + 1, user: author(row.user), aura: row.aura, category: row.category })));
}

/** The topic a user has earned the most Aura in. */
function topTopic(userId: string): string | undefined {
  const totals = new Map<string, number>();
  for (const post of world.posts) {
    if (post.authorId !== userId) continue;
    totals.set(post.topic, (totals.get(post.topic) ?? 0) + auraOn('post', post.id).total);
  }
  return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/* ---- media ---------------------------------------------------------------------- */

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const ACCEPTED = /^(image\/(jpeg|png|webp|gif|avif)|video\/(mp4|webm|quicktime))$/;

function uploadInit(ctx: Ctx): Response {
  const mime = String(ctx.body.mime_type ?? '');
  const size = Number(ctx.body.size_bytes ?? 0);

  if (!ACCEPTED.test(mime)) return fail(415, 'UNSUPPORTED_MEDIA_TYPE', 'That file type is not supported.');
  if (size > MAX_UPLOAD_BYTES) return fail(413, 'PAYLOAD_TOO_LARGE', 'That file is larger than 25 MB.');

  const media: MediaRecord = {
    id: nextId('m'),
    kind: mime.startsWith('video/') ? 'video' : 'image',
    alt: (ctx.body.alt_text as string) ?? null,
    width: null,
    height: null,
    durationMs: null,
    status: 'processing',
  };
  world.media.push(media);

  return ok({
    media_id: media.id,
    // No bytes leave the tab; the client short-circuits the PUT in dummy mode and
    // reports simulated progress instead.
    upload: { url: `dummy://upload/${media.id}`, method: 'PUT', headers: { 'Content-Type': mime } },
  });
}

function uploadComplete(ctx: Ctx, mediaId: string): Response {
  const media = mediaById(mediaId);
  if (!media) return NOT_FOUND();
  media.status = 'ready';
  if (ctx.body.alt_text !== undefined) media.alt = (ctx.body.alt_text as string) ?? null;
  // Dimensions the real pipeline would probe from the file.
  media.width = media.kind === 'video' ? 1920 : 1080;
  media.height = media.kind === 'video' ? 1080 : 1350;
  return ok({ media_id: media.id, status: media.status });
}

function setAltText(ctx: Ctx, mediaId: string): Response {
  const media = mediaById(mediaId);
  if (!media) return NOT_FOUND();
  media.alt = (ctx.body.alt_text as string | null) ?? null;
  return ok(null);
}

/* ---- safety ---------------------------------------------------------------------- */

function report(ctx: Ctx): Response {
  const targetType = String(ctx.body.target_type ?? '');
  const targetId = String(ctx.body.target_id ?? '');
  const exists = targetType === 'post' ? postById(targetId) : commentById(targetId);
  if (!exists) return NOT_FOUND();

  world.reports.push({
    targetType,
    targetId,
    reasonCode: String(ctx.body.reason_code ?? 'other'),
    description: ctx.body.description as string | undefined,
    at: Date.now(),
  });
  return ok({ received: true }, {}, 202);
}
