/*
 * App shell + routing.
 *
 * Route-level code splitting (§24 "split feature-heavy surfaces"): only Splash,
 * Auth and Home are worth eager loading — everything else arrives on navigation.
 * The shell itself implements §9.2's desktop pattern: left rail, centered content
 * column, optional right rail, with the bottom nav swapped in below 900px.
 */

import { Suspense, lazy, useEffect } from 'react';
import { useRoute, useScrollRestoration } from './router';
import { session } from '../state/session';
import { useMediaQuery } from '../lib/hooks';
import { Spinner } from '../components/foundation';
import { OfflineBanner, ToastHost } from '../components/feedback';
import { BottomNav, SideRail } from '../components/navigation';
import { RightRail } from './RightRail';
import Splash from './routes/Splash';
import Home from './routes/Home';

const Auth = lazy(() => import('./routes/Auth'));
const PostView = lazy(() => import('./routes/PostView'));
const Create = lazy(() => import('./routes/Create'));
const Activity = lazy(() => import('./routes/Activity'));
const Profile = lazy(() => import('./routes/Profile'));
const Explore = lazy(() => import('./routes/Explore'));
const Settings = lazy(() => import('./routes/Settings'));
const Leaderboard = lazy(() => import('./routes/Leaderboard'));

/** Surfaces that render without the app chrome. */
const BARE = new Set(['/', '/auth']);

function Screen({ path }: { path: string }) {
  const [head] = path.split('/').filter(Boolean);

  switch (head) {
    case undefined:
      return <Splash />;
    case 'auth':
      return <Auth />;
    case 'home':
      return <Home />;
    case 'post':
      return <PostView />;
    case 'create':
      return <Create />;
    case 'activity':
      return <Activity />;
    case 'profile':
      return <Profile />;
    case 'explore':
      return <Explore />;
    case 'settings':
      return <Settings />;
    case 'leaderboard':
      return <Leaderboard />;
    default:
      return <NotFound />;
  }
}

function NotFound() {
  return (
    <div className="state-block">
      <h2 className="t-h2">That page doesn't exist</h2>
      <p className="t-body muted">The link may be old, or the content may have been removed.</p>
      <a className="btn btn-secondary btn-md" href="#/home">
        Back to feed
      </a>
    </div>
  );
}

export default function App() {
  const route = useRoute();
  const { authed, booting, offline, theme } = session.useSelector((s) => ({
    authed: s.authed,
    booting: s.booting,
    offline: s.offline,
    theme: s.theme,
  }));
  const isDesktop = useMediaQuery('(min-width: 900px)');
  // The right rail only exists once the grid has a third column (screens.css).
  const hasRightRail = useMediaQuery('(min-width: 1180px)');
  const bare = BARE.has(route.path);

  useScrollRestoration(route.path, true);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Deep-linking into the app before "auth" bounces to the entry screen (§9.3).
  // Held until session restore resolves, so a returning user with a valid session
  // is not thrown back to the splash for the duration of one API round trip.
  useEffect(() => {
    if (!booting && !authed && !bare) window.location.replace('#/');
  }, [authed, booting, bare]);

  if (bare) {
    return (
      <>
        <Suspense fallback={<RouteFallback />}>
          <Screen path={route.path} />
        </Suspense>
        <ToastHost />
      </>
    );
  }

  return (
    <>
      {/* Not an href — "#main" would be read as a route by the hash router. */}
      <button
        type="button"
        className="skip-link t-label"
        onClick={() => document.getElementById('main')?.focus()}
      >
        Skip to content
      </button>
      <OfflineBanner offline={offline} />

      <div className="shell">
        {isDesktop && <SideRail />}

        <main id="main" className="column" tabIndex={-1}>
          <Suspense fallback={<RouteFallback />}>
            <Screen path={route.path} />
          </Suspense>
        </main>

        {hasRightRail && <RightRail />}
      </div>

      {!isDesktop && <BottomNav />}
      <ToastHost />
    </>
  );
}

function RouteFallback() {
  return (
    <div className="route-fallback">
      <Spinner size={22} label="Loading" />
    </div>
  );
}
