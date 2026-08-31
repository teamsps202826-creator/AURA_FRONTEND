/*
 * Login / Sign Up (Design Spec §10.2).
 *
 * Validation is inline and non-annoying: fields validate on blur and on submit,
 * never on every keystroke before the user has finished. Failure copy never
 * reveals whether an account exists (§10.2 "no account enumeration").
 */

import { useState } from 'react';
import { navigate } from '../router';
import { login, register } from '../../api/client';
import { session } from '../../state/session';
import { useSubmit } from '../../lib/hooks';
import { cx } from '../../lib/format';
import { Button, Field, Input } from '../../components/foundation';
import { InlineError } from '../../components/feedback';
import { BrandMark } from '../../components/navigation';
import { DUMMY_API } from '../../api/dummy';

type Mode = 'login' | 'signup';

interface Errors {
  identifier?: string;
  username?: string;
  password?: string;
}

/** The API's floor, and the reason the copy below asks for a passphrase. */
const MIN_PASSWORD = 12;

const authenticate = (mode: Mode, identifier: string, username: string, password: string) =>
  mode === 'login'
    ? login(identifier, password)
    : register({ email: identifier.trim(), username: username.trim(), password });

export default function Auth() {
  const [mode, setMode] = useState<Mode>('login');
  // The dummy backend seeds a demo account; a live build starts with an empty field
  // rather than a suggestion that will not authenticate against a real API.
  const [identifier, setIdentifier] = useState(DUMMY_API ? 'demo@aura.local' : '');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Errors>({});
  const submit = useSubmit(authenticate);

  const validate = (): Errors => {
    const next: Errors = {};
    if (!identifier.trim()) next.identifier = 'Enter your email or username.';
    else if (identifier.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(identifier))
      next.identifier = "That email doesn't look right.";
    else if (mode === 'signup' && !identifier.includes('@')) next.identifier = 'Enter an email address.';
    if (mode === 'signup') {
      if (username.trim().length < 3) next.username = 'Pick a username with at least 3 characters.';
      else if (!/^[a-z0-9._]+$/i.test(username)) next.username = 'Letters, numbers, dots and underscores only.';
    }
    // Only the sign-up form enforces the length rule. Applying it at login would
    // lock out anyone whose existing password predates the policy, and would leak
    // the policy to someone guessing credentials.
    if (mode === 'signup' && password.length < MIN_PASSWORD) {
      next.password = `Use at least ${MIN_PASSWORD} characters — a short sentence works well.`;
    } else if (!password) {
      next.password = 'Enter your password.';
    }
    return next;
  };

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    setTouched({ identifier: true, username: true, password: true });
    if (Object.keys(found).length) return;

    const user = await submit.run(mode, identifier, username, password);
    if (!user) return;
    // The password is not kept around after it has been exchanged for a session.
    setPassword('');
    session.set({ authed: true, booting: false });
    navigate('/home', { replace: true });
  };

  const blur = (key: keyof Errors) => () => {
    setTouched((t) => ({ ...t, [key]: true }));
    setErrors(validate());
  };

  const show = (key: keyof Errors) => (touched[key] ? errors[key] : undefined);

  return (
    <main className="auth" id="main">
      <div className="splash-glow" aria-hidden="true" />
      <div className="auth-card card">
        <div className="auth-head">
          <BrandMark size={44} />
          <h1 className="t-h1">{mode === 'login' ? 'Welcome back' : 'Make an account'}</h1>
          <p className="t-body muted">
            {mode === 'login'
              ? 'Pick up where you left off.'
              : 'Two fields and a password. That’s the whole thing.'}
          </p>
        </div>

        <div className="segmented" role="tablist" aria-label="Login or sign up">
          {(['login', 'signup'] as Mode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={cx('segment', 't-label', mode === m && 'is-active')}
              onClick={() => {
                setMode(m);
                setErrors({});
                setTouched({});
                submit.clearError();
              }}
            >
              {m === 'login' ? 'Log in' : 'Sign up'}
            </button>
          ))}
        </div>

        {DUMMY_API && mode === 'login' && (
          <p className="t-micro dim auth-legal">
            Demo build — this app runs entirely in your browser. Log in as{' '}
            <strong>demo@aura.local</strong> with any password, or sign up for a fresh,
            empty account.
          </p>
        )}

        <form className="auth-form" onSubmit={onSubmit} noValidate>
          <Field label={mode === 'login' ? 'Email or username' : 'Email'} error={show('identifier')}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type={mode === 'login' ? 'text' : 'email'}
                autoComplete={mode === 'login' ? 'username' : 'email'}
                value={identifier}
                invalid={invalid}
                aria-describedby={describedBy}
                onChange={(e) => setIdentifier(e.target.value)}
                onBlur={blur('identifier')}
              />
            )}
          </Field>

          {mode === 'signup' && (
            <Field label="Username" hint="This is how people find you. You can change it later." error={show('username')}>
              {({ id, describedBy, invalid }) => (
                <Input
                  id={id}
                  value={username}
                  invalid={invalid}
                  placeholder="yourname"
                  autoComplete="username"
                  aria-describedby={describedBy}
                  onChange={(e) => setUsername(e.target.value)}
                  onBlur={blur('username')}
                />
              )}
            </Field>
          )}

          <Field
            label="Password"
            hint={mode === 'signup' ? `At least ${MIN_PASSWORD} characters. Length beats punctuation.` : undefined}
            error={show('password')}
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="password"
                value={password}
                invalid={invalid}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                aria-describedby={describedBy}
                onChange={(e) => setPassword(e.target.value)}
                onBlur={blur('password')}
              />
            )}
          </Field>

          {submit.error && <InlineError message={submit.error} />}

          <Button type="submit" size="lg" full loading={submit.pending}>
            {mode === 'login' ? 'Log in' : 'Create account'}
          </Button>

          {mode === 'login' && (
            <button type="button" className="link-btn t-label auth-forgot">
              Forgot password?
            </button>
          )}
        </form>

        <p className="t-micro dim auth-legal">
          {mode === 'signup' ? (
            <>
              Creating an account means you agree to the <a href="#/settings">Terms</a> and{' '}
              <a href="#/settings">Privacy Policy</a>.
            </>
          ) : (
            <>Trouble logging in? <a href="#/settings">Get help</a>.</>
          )}
        </p>
      </div>
    </main>
  );
}
