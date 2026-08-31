import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import './design-system/tokens.css';
import './design-system/base.css';
import './design-system/components.css';
import './design-system/screens.css';

import App from './app/App';
import { bootstrapSession, getUnreadCount } from './api/client';
import { applyTheme, session } from './state/session';

applyTheme();

const root = document.getElementById('root')!;
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

/*
 * Session restore runs alongside the first paint rather than blocking it.
 *
 * Blocking would tie time-to-first-pixel to an API round trip, and this app has a
 * meaningful screen to show before it knows who you are. `booting` keeps the shell
 * from bouncing a returning user to the splash while the answer is still in flight.
 */
void bootstrapSession()
  .then(async (user) => {
    session.set({ authed: user !== null, booting: false });
    if (!user) return;
    // The nav badge should reflect the account, not a placeholder. A failure here
    // leaves the badge at zero rather than blocking the app on a cosmetic count.
    session.set({ unread: await getUnreadCount().catch(() => 0) });
  })
  .catch(() => session.set({ authed: false, booting: false }));

// Hand off from the inline splash paint once React has rendered.
requestAnimationFrame(() => document.getElementById('boot')?.remove());
