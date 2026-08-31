/*
 * The Aura API client.
 *
 * Every function here is the same shape the prototype's mock client exposed, so the
 * screens did not have to change to move from fixtures to a live backend. What is
 * behind them is now real: one HTTP call per action, against the contract in
 * Document 05.
 *
 * Three things are worth knowing before reading:
 *
 *   `CURRENT_USER_ID` is a live binding, not a constant. It is empty until a session
 *   is restored or created, then holds the signed-in user's id. Components import it
 *   directly and ES module live bindings mean they see the update without a prop
 *   drill through the tree.
 *
 *   Idempotency keys are per *user intent*, not per request. §18.1 makes the header
 *   mandatory on POST /aura, and the point of it is that a retry — automatic or a
 *   human pressing the button again after a timeout — resolves to the original
 *   award rather than a second one. So a key is minted for an action and kept until
 *   that action succeeds.
 *
 *   The API paginates with opaque cursors. They are passed straight back and never
 *   parsed or constructed here, which is the contract (§17).
 */

import { del, get, patch, post, refreshSession, adoptSession, ApiError, failure, newIdempotencyKey } from './http';
import { clearSession, getSession } from './tokens';
import { DUMMY_API, simulateUpload } from './dummy';
import {
  cachedUsers,
  forgetUsers,
  peekUser,
  toAuthor,
  toComment,
  toNotification,
  toPost,
  toUser,
  type ApiComment,
  type ApiMe,
  type ApiNotification,
  type ApiPost,
  type ApiUser,
} from './adapters';
import type {
  AuraNotification,
  Comment,
  DiscoverPayload,
  FeedSurface,
  ID,
  LeaderboardEntry,
  Media,
  Page,
  Post,
  User,
} from './types';

export { ApiError, failure };
export { peekUser, cachedUsers };

/** The signed-in user's id. Empty string until a session exists. */
export let CURRENT_USER_ID = '';

export const isAuthenticated = (): boolean => getSession() !== null;

/* ---- idempotency ----------------------------------------------------------- */

/*
 * A key survives failure and is discarded on success. That is the whole trick: the
 * user pressing "Give Aura" again after a timeout is retrying one intent, and must
 * not be charged twice for it, while a genuinely new award mints a new key.
 */
const intents = new Map<string, string>();

function keyFor(intent: string): string {
  const existing = intents.get(intent);
  if (existing) return existing;
  const key = newIdempotencyKey();
  intents.set(intent, key);
  return key;
}

const settle = (intent: string) => void intents.delete(intent);

/* ---- session --------------------------------------------------------------- */

interface SessionPayload {
  user: ApiMe;
  session: { access_token: string; refresh_token: string; expires_in: number; session_id: string };
}

function adopt(payload: SessionPayload): User {
  adoptSession(payload);
  CURRENT_USER_ID = payload.user.id;
  return toUser(payload.user);
}

export async function register(input: { email: string; username: string; password: string }): Promise<User> {
  const { data } = await post<SessionPayload>('/auth/register', { body: input, anonymous: true });
  return adopt(data);
}

export async function login(identifier: string, password: string): Promise<User> {
  const { data } = await post<SessionPayload>('/auth/login', { body: { identifier, password }, anonymous: true });
  return adopt(data);
}

/**
 * Restore a session on page load.
 *
 * Resolves to the signed-in user, or null when there is no usable session. A failed
 * restore is not an error the user should see — it is simply the logged-out state,
 * so the only thing that leaks out of here is the answer to "who is this?".
 */
export async function bootstrapSession(): Promise<User | null> {
  if (!getSession()) return null;

  try {
    const { data } = await get<ApiMe>('/users/me');
    CURRENT_USER_ID = data.id;
    return toUser(data);
  } catch (error) {
    // A network failure means "unknown", not "logged out" — clearing the tokens
    // there would sign people out every time the API restarts. Only an auth
    // rejection is conclusive.
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      clearSession();
      CURRENT_USER_ID = '';
      return null;
    }
    // One refresh attempt, in case the access token expired while the tab was closed.
    try {
      await refreshSession();
      const { data } = await get<ApiMe>('/users/me');
      CURRENT_USER_ID = data.id;
      return toUser(data);
    } catch {
      clearSession();
      CURRENT_USER_ID = '';
      return null;
    }
  }
}

export async function logout(): Promise<void> {
  const session = getSession();
  try {
    if (session) await post('/auth/logout', { body: { refresh_token: session.refreshToken } });
  } catch {
    // Best effort. The local session is dropped either way — refusing to log out
    // because the network is down would be absurd.
  } finally {
    clearSession();
    forgetUsers();
    intents.clear();
    CURRENT_USER_ID = '';
  }
}

/* ---- users ----------------------------------------------------------------- */

export async function getUser(id: ID): Promise<User> {
  const { data } = await get<ApiUser>(`/users/${id}`);
  return toUser(data);
}

export async function getUserByUsername(username: string): Promise<User> {
  const { data } = await get<ApiUser>(`/users/by-username/${encodeURIComponent(username)}`);
  return toUser(data);
}

/**
 * Follow or unfollow, whichever the current state implies.
 *
 * The cache is the source of truth for "am I following?" because that is what the
 * button rendered from. Re-reading the profile afterwards keeps the follower count
 * honest rather than incrementing a local number and hoping.
 */
export async function toggleFollow(id: ID): Promise<User> {
  const following = peekUser(id)?.isFollowing ?? false;
  if (following) await del(`/users/${id}/follow`);
  else await post(`/users/${id}/follow`);
  return getUser(id);
}

export async function updateMe(update: Partial<Pick<User, 'displayName' | 'bio'>>): Promise<User> {
  const body: Record<string, unknown> = {};
  if (update.displayName !== undefined) body.display_name = update.displayName;
  if (update.bio !== undefined) body.bio = update.bio;
  const { data } = await patch<ApiMe>('/users/me', { body });
  return toUser(data);
}

export async function blockUser(id: ID): Promise<{ blocked: true }> {
  await post(`/users/${id}/block`);
  return { blocked: true };
}

/* ---- feed and posts --------------------------------------------------------- */

/** The UI's surface names are hyphenated; the API's are snake_case. */
const surfaceParam = (surface: FeedSurface) => (surface === 'for-you' ? 'for_you' : 'following');

export async function getFeed(surface: FeedSurface, cursor: string | null): Promise<Page<Post>> {
  const { data, meta } = await get<ApiPost[]>('/feed', {
    query: { surface: surfaceParam(surface), limit: 10, cursor: cursor ?? undefined },
  });
  return { items: data.map(toPost), nextCursor: meta.pagination?.next_cursor ?? null };
}

export async function getPost(id: ID): Promise<Post> {
  const { data } = await get<ApiPost>(`/posts/${id}`);
  return toPost(data);
}

export async function getUserPosts(authorId: ID): Promise<Post[]> {
  const { data } = await get<ApiPost[]>(`/users/${authorId}/posts`, { query: { limit: 20 } });
  return data.map(toPost);
}

export async function createPost(input: { text: string; media: Media | null }): Promise<Post> {
  const text = input.text.trim();
  // The intent is the draft itself: retrying a failed publish of the same text must
  // not produce two posts, but editing it first is a different post.
  const intent = `post:${text}:${input.media?.id ?? ''}`;

  /*
   * Save alt text here rather than trusting the composer's incremental save.
   * That save fires on blur, and there is no guarantee a blur ever happens — someone
   * can type a description and hit the keyboard's Done, or submit while the field
   * still has focus. Accessibility text is not something to lose to a missed event,
   * so publishing always persists what the field holds.
   */
  if (input.media?.id && input.media.alt.trim()) {
    await setMediaAltText(input.media.id, input.media.alt).catch(() => undefined);
  }

  const { data } = await post<ApiPost>('/posts', {
    body: {
      post_type: input.media ? input.media.kind : 'text',
      caption: text,
      media_ids: input.media?.id ? [input.media.id] : undefined,
    },
    idempotencyKey: keyFor(intent),
  });

  settle(intent);
  return toPost(data);
}

/* ---- media ------------------------------------------------------------------ */

/**
 * The controlled upload flow (§9.1–§9.2): ask for a target, PUT the bytes straight
 * to object storage, then confirm.
 *
 * The bytes never pass through the API, and the browser never sees storage
 * credentials — the pre-signed URL is scoped to one key, one content type and one
 * exact size, and the server re-checks the stored object before the asset can be
 * attached to anything.
 */
export async function uploadMedia(file: File, options: { alt?: string; onProgress?: (pct: number) => void } = {}): Promise<Media> {
  const { data: session } = await post<{ media_id: string; upload: { url: string; method: 'PUT'; headers: Record<string, string> } }>(
    '/media/upload-init',
    { body: { mime_type: file.type, size_bytes: file.size, alt_text: options.alt || undefined } },
  );

  await putWithProgress(session.upload.url, file, session.upload.headers, options.onProgress);

  const { data: completed } = await post<{ media_id: string; status: string }>(`/media/${session.media_id}/complete`, {
    body: { alt_text: options.alt || undefined },
  });

  const isVideo = file.type.startsWith('video/');
  return {
    id: completed.media_id,
    kind: isVideo ? 'video' : 'image',
    // Locally previewable immediately; the processed URL arrives with the post.
    url: URL.createObjectURL(file),
    seed: Math.floor(Math.random() * 360),
    alt: options.alt ?? '',
    aspect: isVideo ? '16:9' : '4:5',
    glyph: isVideo ? '▶' : '🖼️',
  };
}

/**
 * Alt text lives on the asset, not the post, so it is saved as it is typed rather
 * than at publish time — and it survives the same image being reused.
 */
export async function setMediaAltText(mediaId: ID, alt: string): Promise<void> {
  await patch(`/media/${mediaId}/alt-text`, { body: { alt_text: alt.trim() || null } });
}

/** XHR rather than fetch: this is the one place real upload progress is needed. */
function putWithProgress(
  url: string,
  file: File,
  headers: Record<string, string>,
  onProgress?: (pct: number) => void,
): Promise<void> {
  /*
   * The one place bytes would leave the tab, and the one place the dummy backend
   * cannot intercept — this PUT goes to object storage, not to the API. With no
   * storage to sign a URL for, progress is simulated over a realistic interval so
   * the §10.5 upload states still run their full course.
   */
  if (DUMMY_API) return simulateUpload(file.size, onProgress);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url, true);
    // The signature covers Content-Type and Content-Length; deviating invalidates it.
    for (const [name, value] of Object.entries(headers)) {
      if (name.toLowerCase() === 'content-length') continue; // Set by the browser.
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.((event.loaded / event.total) * 100);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new ApiError("That upload didn't go through. Try again.", 'rejected', 'UPLOAD_FAILED', xhr.status));
    xhr.onerror = () => reject(new ApiError("We couldn't reach storage. Check your connection.", 'network', 'NETWORK_ERROR', 0, true));
    xhr.ontimeout = () => reject(new ApiError('That upload took too long.', 'network', 'TIMEOUT', 0, true));
    xhr.timeout = 120_000;
    xhr.send(file);
  });
}

/* ---- comments ---------------------------------------------------------------- */

export async function getComments(postId: ID): Promise<Comment[]> {
  const { data } = await get<ApiComment[]>(`/posts/${postId}/comments`, { query: { sort: 'top', limit: 20 } });
  return data.map(toComment);
}

export async function createComment(postId: ID, text: string, parentId: ID | null): Promise<Comment> {
  const trimmed = text.trim();
  const intent = `comment:${parentId ?? postId}:${trimmed}`;
  const path = parentId ? `/comments/${parentId}/replies` : `/posts/${postId}/comments`;

  const { data } = await post<ApiComment>(path, { body: { text: trimmed }, idempotencyKey: keyFor(intent) });
  settle(intent);
  return toComment(data);
}

/* ---- aura --------------------------------------------------------------------- */

export type AuraTarget = { type: 'post' | 'comment'; id: ID };

/**
 * Give Aura.
 *
 * The server decides everything that matters — who the giver is, whether the target
 * is eligible, and whether this key has already been honoured. The client's only job
 * is to send the same key for the same intent, which is what makes a retry safe.
 */
export async function giveAura(target: AuraTarget, amount: number): Promise<{ aura: number; myAura: number }> {
  const intent = `aura:${target.type}:${target.id}:${amount}`;

  const { data } = await post<{ target_totals: { aura: number; viewer_aura: number } }>('/aura', {
    body: { target_type: target.type, target_id: target.id, amount },
    idempotencyKey: keyFor(intent),
  });

  settle(intent);
  return { aura: data.target_totals.aura, myAura: data.target_totals.viewer_aura };
}

/* ---- notifications ------------------------------------------------------------- */

export async function getNotifications(): Promise<AuraNotification[]> {
  const { data } = await get<ApiNotification[]>('/notifications', { query: { limit: 30 } });
  return data.map(toNotification);
}

export async function markNotificationRead(id: ID): Promise<boolean> {
  await post(`/notifications/${id}/read`);
  return true;
}

export async function markNotificationsRead(): Promise<boolean> {
  await post('/notifications/read-all');
  return true;
}

export const unreadCount = (list: AuraNotification[]): number => list.filter((n) => !n.read).length;

export async function getUnreadCount(): Promise<number> {
  const { data } = await get<{ unread_count: number }>('/notifications/unread-count');
  return data.unread_count;
}

/* ---- discovery ------------------------------------------------------------------ */

interface ApiDiscover {
  trending: { topic: string; posts: number }[];
  rising: ApiUser[];
  top_comments: ApiComment[];
  popular: ApiPost[];
}

export async function getDiscover(): Promise<DiscoverPayload> {
  const { data } = await get<ApiDiscover>('/discover');
  return {
    trending: data.trending,
    rising: data.rising.map(toUser),
    topComments: data.top_comments.map(toComment),
    popular: data.popular.map(toPost),
  };
}

export async function search(q: string): Promise<{ users: User[]; posts: Post[] }> {
  const term = q.trim();
  // The API returns nothing under two characters; saving the round trip keeps the
  // search box responsive while someone is still typing the first letter.
  if (term.length < 2) return { users: [], posts: [] };

  const { data } = await get<{ users: ApiUser[]; posts: ApiPost[] }>('/discover', { query: { q: term, limit: 20 } });
  return { users: data.users.map(toUser), posts: data.posts.map(toPost) };
}

const PERIOD: Record<string, string> = {
  daily: 'daily',
  weekly: 'weekly',
  'all-time': 'all_time',
};

export async function getLeaderboard(period: string): Promise<LeaderboardEntry[]> {
  const { data } = await get<{ rank: number; user: ApiUser; aura: number; category: string }[]>('/leaderboard', {
    query: { period: PERIOD[period] ?? 'weekly' },
  });
  return data.map((entry) => ({
    rank: entry.rank,
    // Leaderboard rows carry an author block, not a full profile.
    user: toAuthor(entry.user),
    aura: entry.aura,
    category: entry.category,
  }));
}

/* ---- safety ---------------------------------------------------------------------- */

/** The report sheet's human wording → the contract's reason_code enum. */
const REASON_CODE: Record<string, string> = {
  'Harassment or bullying': 'harassment',
  'Hate or discrimination': 'hate_speech',
  'Spam or scam': 'spam',
  'Nudity or sexual content': 'nudity',
  'Violence or self-harm': 'violence',
  Misinformation: 'misinformation',
  'Something else': 'other',
};

export async function report(target: AuraTarget, reason: string, details: string): Promise<{ received: true }> {
  const intent = `report:${target.type}:${target.id}`;
  await post('/reports', {
    body: {
      target_type: target.type,
      target_id: target.id,
      reason_code: REASON_CODE[reason] ?? 'other',
      description: details.trim() || undefined,
    },
    idempotencyKey: keyFor(intent),
  });
  settle(intent);
  return { received: true };
}
