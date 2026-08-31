# Aura — frontend

The Aura web client, built directly against
`Aura_Document_06_UI_UX_and_Design_System_Specification.docx` (AURA-UI-001 v1.0) and
talking to the backend contract in Document 05 (AURA-API-001).

Every MVP screen in §10 is implemented with real loading, empty, error and success
states, and the design tokens from §4–§7 as the single source of styling.

```bash
npm install
npm run dev      # http://localhost:5173 — no backend required
```

Log in as **demo@aura.local** with any password, or sign up to see the app from a
genuinely empty account.

```bash
npm run build    # typecheck + production build
npm run preview  # serve the build
```

---

## It runs without a backend

By default this app talks to a **dummy backend that runs in the tab** — a seeded
world of people, posts, comments and an Aura ledger, living in `localStorage`.
Nothing leaves the browser, and there is no server to start.

It is installed *underneath* the HTTP layer rather than in place of the API client,
which is the point:

```
routes → client.ts → http.ts → ┬─ fetch()            VITE_API_MODE=live
                               └─ src/api/dummy/     VITE_API_MODE=dummy (default)
```

Everything above that fork is the real implementation, running for real: `{data,
meta}` envelopes, the error-code → product-copy map, retry-with-jitter on safe
requests only, single-flight token refresh with rotation, and idempotency keys
scoped to a user intent. The dummy answers with a genuine `Response`, so switching
to a live API changes one environment variable and no code.

The consequences are the interesting part:

- **Errors are real HTTP errors.** Giving Aura to your own post returns 422
  `NOT_ELIGIBLE` and you see the copy a live backend would have triggered — not a
  happy path with the branch hidden.
- **Nothing on screen is a stored number.** Aura totals, follower counts, comment
  counts and leaderboard ranks are all derived from the ledger and the follow set,
  so one award moves the post, the author's profile, their rank and the recipient's
  Activity feed at once. They cannot disagree.
- **Retries are safe.** Replay an idempotency key and you get the first response
  back, not a second award.
- **Writes persist.** Post something, reload, it is still there. Settings →
  **Reset demo data** reseeds the world.

The seed is fixed, so two people opening the prototype see the same numbers and can
talk about them. Media is a deterministic gradient drawn from the asset id — no
image hosting, no network fetch, and the upload flow reports simulated progress
rather than sending bytes anywhere.

### Pointing it at a real API

```bash
VITE_API_MODE=live npm run dev              # proxies /api to localhost:3000
VITE_API_URL=https://api.example.com/api/v1 npm run build   # implies live
```

Full configuration is in [.env.example](.env.example). With a backend running, the
whole stack starts with `../dev.sh`.

---

## Stack, and why

| Choice | Reason |
| --- | --- |
| **React 19 + Vite 6 + TypeScript** | Fast dev server, small modern output, and the spec's §29 structure maps onto it cleanly. |
| **Zero runtime dependencies beyond React** | The whole app is ~63 kB of app code + 194 kB React, both gzip-compressible. No UI kit, no CSS framework, no state library. |
| **Hand-written hash router** (`src/app/router.tsx`) | ~90 lines, and it does the two things §9.3 actually asks for: deep links restore context, and back navigation restores feed scroll position. |
| **`useSyncExternalStore` store** (`src/state/store.ts`) | ~40 lines. A state library would have been one of the largest things in the bundle. |
| **Plain CSS with custom properties** | §17 wants tokens implemented centrally so a rebrand never touches a screen. Utility-class frameworks push token decisions back into markup. |
| **Route-level code splitting** | §24 asks for feature-heavy surfaces to be split. Only Splash, Auth and Home are in the entry chunk; Leaderboard, Settings, Explore etc. load on navigation. |

**Performance notes (§24).** The splash paints from inline CSS in `index.html` before
React boots, so there is no blank frame on a slow connection. Session restore runs
*alongside* that first paint rather than blocking it. Icons are inline SVG paths — no
icon font, no sprite request. Feed cards render from the feed response alone: posts
embed their author, so scrolling never triggers a request per author. Uploaded media
lazy-loads into a placeholder already sized to its final aspect ratio, so the card
does not reflow when the image lands. Animations are transform/opacity only, and
`prefers-reduced-motion` is respected globally with an in-app override on top.

---

## Layout

```
src/
  api/
    config.ts      where the API lives (relative by default; proxied in dev)
    tokens.ts      access + refresh token storage
    http.ts        envelopes, retries, single-flight refresh, error copy
    adapters.ts    snake_case API views → camelCase UI types, + the author cache
    client.ts      one function per user action (the §20 endpoint map)
  analytics/       §21 event taxonomy, streamed live into Settings
  app/
    router.tsx     hash router + scroll restoration
    App.tsx        shell, route table, lazy boundaries
    RightRail.tsx  desktop contextual rail (§9.2)
    routes/        one file per screen in §10
  components/
    foundation/    §8.1 — Button, Input, Avatar, Chip, Badge, Skeleton, Switch…
    social/        §8.2 — PostCard, CommentItem, FollowButton, ReputationSummary…
    navigation/    §9   — BottomNav, SideRail, TopAppBar
    feedback/      §8.3 — Toast, Sheet, ConfirmDialog, Empty/Error/Offline
  design-system/   tokens.css, base.css, components.css, screens.css, Icon.tsx
  features/
    aura/          the Give Aura signature interaction (§10.7, §13.2)
    safety/        report, block, moderation states (§22)
  lib/             async/submit/focus-trap hooks, formatting
  state/           session, theme, feature flags, Aura budget
  api/dummy/
    content.ts     the seeded world, written by hand
    world.ts       records, persistence, and every derived number
    server.ts      the Document 05 contract, implemented in the tab
```

---

## What the spec asked for, and where it lives

| Spec | Implementation |
| --- | --- |
| §10.1 Splash | [Splash.tsx](src/app/routes/Splash.tsx) — states the loop in words, no artificial delay |
| §10.2 Login / Sign Up | [Auth.tsx](src/app/routes/Auth.tsx) — segmented control, inline validation on blur, no account enumeration in error copy |
| §10.3 Home Feed | [Home.tsx](src/app/routes/Home.tsx) — For You / Following, skeletons, cursor pagination, empty + error + retry |
| §10.4 Card hierarchy | [PostCard.tsx](src/components/social/PostCard.tsx) — author → text → media → actions → reason. No follower counts on the card |
| §10.5 Create Post | [Create.tsx](src/app/routes/Create.tsx) — upload progress, alt-text prompt, local draft, failure keeps the text |
| §10.6 Content View | [PostView.tsx](src/app/routes/PostView.tsx) — top comment first, inline reply, comment skeletons |
| §10.7 Give Aura | [AuraPicker.tsx](src/features/aura/AuraPicker.tsx) — +1/+5/+10, optional reaction, configurable confirmation, subtle budget |
| §10.8 Activity | [Activity.tsx](src/app/routes/Activity.tsx) — category filters, grouped rows, deep links, subtle unread |
| §10.9–10.10 Profile | [Profile.tsx](src/app/routes/Profile.tsx) — reputation split across posts/comments, never one giant number |
| §10.11 Explore | [Explore.tsx](src/app/routes/Explore.tsx) — search, recents, trending, Rising, Top Comments |
| §11.1 Leaderboard | [Leaderboard.tsx](src/app/routes/Leaderboard.tsx) — flag-gated, lazy, own position pinned, opt-out on the page |
| §12 UI states | [hooks.ts](src/lib/hooks.ts) `useAsync` / `useSubmit` — duplicate submission is blocked at the control |
| §22 Safety | [SafetyMenu.tsx](src/features/safety/SafetyMenu.tsx) — report reasons, block confirmation, moderation notices |

### Open decisions (§28) are switches, not hardcoded values

`/#/settings` exposes them live so nothing in this prototype pretends a product
decision has been made:

- **UI-003** light/dark theme, plus a reduce-motion override
- **UI-004** daily Aura budget — on/off and the amount (the spec explicitly warns
  against treating "50 Aura" as fixed)
- **UI-005** confirmation step before sending Aura
- **UI-006/007/008** Rising, Top Comments, Leaderboard, Aura Battle flags
- Composer polls and save/share, both outside MVP scope

The same screen has an **offline toggle and a failure-rate slider**, so the §26
requirement that every failed action be recoverable can be exercised by hand, and a
live feed of the **§21 analytics events** you just triggered.

---

## Accessibility (§15)

Focus is never removed and stays visible on every surface; icon-only buttons carry
labels; the Aura selection, unread state and errors are all conveyed by text or shape
as well as colour; dialogs trap focus and restore it on close; touch targets are 44px
at default size; toasts announce politely rather than assertively; media carries alt
text and the composer nudges for it.

---

## What is deliberately not built

- **Aura Battle** (§11.2) — Phase 3 in the roadmap. The flag exists so nothing in the
  code assumes its absence, but the surface is not designed here.
- **Comment history tab** on Profile — a later surface; the tab is present so the
  layout is honest about it.
- **Delete post / delete comment** — the API supports both; the menu items still say
  they are stubbed rather than silently doing nothing.
- **Password recovery** — the "Forgot password?" link is inert. The backend implements
  the flow, but it delivers the token by email, and there is no mail transport wired
  up locally.

---

## Talking to the backend

`src/api/` is the whole seam — which is why the dummy backend could be installed
inside it without a screen noticing — and the four decisions inside it are described
in the [root README](../README.md#how-the-two-halves-connect): a proxied relative base URL,
single-flight token refresh, retries only where they are safe, and idempotency keys
scoped to a user intent rather than a request.

Two smaller things that shape the UI:

**Actions come from the server.** A post carries `actions.can_give_aura`, so the Aura
button no longer infers availability from "is the author me?" — which was only one of
the reasons it can be unavailable. Eligibility is decided in one place, inside the
transaction that would perform the award.

**Author blocks are cached, not re-fetched.** Every response that embeds an author
feeds a synchronous cache, which is what lets components read `peekUser(id)` during
render. A partial author block never overwrites a full profile, so follower counts do
not blank out mid-scroll.
