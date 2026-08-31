/*
 * Splash / Entry (Design Spec §10.1).
 *
 * The UX test in §25.2 #1 is "can a new user explain what Aura does after viewing
 * the entry screen?" — so this screen states the loop in plain words instead of
 * showing a logo and a spinner. No artificial delay (§10.1 "Loading").
 */

import { navigate } from '../router';
import { Button } from '../../components/foundation';
import { BrandMark } from '../../components/navigation';
import { session } from '../../state/session';

const LOOP = [
  { glyph: '👀', label: 'Find something good' },
  { glyph: '💬', label: 'Add something useful' },
  { glyph: '✨', label: 'Send Aura' },
  { glyph: '📈', label: 'Build your reputation' },
];

export default function Splash() {
  const enter = (authed: boolean) => {
    session.set({ authed });
    navigate(authed ? '/home' : '/auth');
  };

  return (
    <main className="splash" id="main">
      <div className="splash-glow" aria-hidden="true" />

      <div className="splash-inner">
        <div className="splash-brand">
          <BrandMark size={64} />
          <h1 className="t-display splash-word">Aura</h1>
        </div>

        <p className="t-h2 splash-pitch">
          Appreciate the people who actually{' '}
          <span className="grad-text">add something</span>.
        </p>
        <p className="t-body-lg muted splash-sub">
          Aura is what you earn when someone finds your post or your comment genuinely worth
          something. Not followers. Not likes. Contribution.
        </p>

        <ul className="splash-loop">
          {LOOP.map((step, i) => (
            <li key={step.label} className="splash-step">
              <span className="splash-step-glyph" aria-hidden="true">
                {step.glyph}
              </span>
              <span className="t-caption">{step.label}</span>
              {i < LOOP.length - 1 && (
                <span className="splash-step-arrow" aria-hidden="true">
                  →
                </span>
              )}
            </li>
          ))}
        </ul>

        <div className="splash-cta">
          <Button size="lg" full onClick={() => enter(false)}>
            Get started
          </Button>
          <button type="button" className="link-btn t-label splash-login" onClick={() => enter(false)}>
            I already have an account
          </button>
        </div>

        <p className="t-micro dim splash-legal">
          By continuing you agree to the <a href="#/settings">Terms</a> and{' '}
          <a href="#/settings">Privacy Policy</a>.
        </p>

        <button type="button" className="splash-skip t-micro dim" onClick={() => enter(true)}>
          Skip auth — jump straight into the prototype
        </button>
      </div>
    </main>
  );
}
