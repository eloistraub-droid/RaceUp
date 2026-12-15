'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Alert, Shell, message, request } from './common';

function Password({ label, name = 'password', create }: { label: string; name?: string; create: boolean }) {
  const [shown, setShown] = useState(false);
  return <label><span>{label}</span><div className="password">
    <input name={name} required type={shown ? 'text' : 'password'} minLength={create ? 12 : undefined}
      maxLength={128} autoComplete={create ? 'new-password' : 'current-password'} />
    <button type="button" className="icon-button" onClick={() => setShown(!shown)}
      aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.8"/>{shown && <path d="m4 3 16 18"/>}
      </svg>
    </button>
  </div></label>;
}

const titles = { login: 'Teacher login', signup: 'Create your teacher account', forgot: 'Forgot your password?', reset: 'Choose a new password' };
const actions = { login: 'Sign in', signup: 'Create account', forgot: 'Send reset link', reset: 'Reset password' };

export function Account({ mode, token }: { mode: keyof typeof titles; token?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const signup = mode === 'signup';
  const reset = mode === 'reset';
  const forgot = mode === 'forgot';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const password = values.get('password');
    const confirmPassword = values.get('confirmPassword');
    const email = values.get('email');
    setError('');
    if ((signup || reset) && password !== confirmPassword) { setError('Passwords must match.'); return; }
    setBusy(true);
    try {
      if (signup) {
        const firstName = values.get('firstName');
        const lastName = values.get('lastName');
        await request('/api/auth/sign-up/email', 'POST', {
          firstName, lastName, name: `${firstName} ${lastName}`, email, password, confirmPassword,
          school: values.get('school') || undefined,
        });
        router.push('/teacher');
      } else if (forgot) {
        await request('/api/auth/request-password-reset', 'POST', { email, redirectTo: location.origin + '/account/reset' });
        setDone('If an account matches that email, a reset link will arrive shortly.');
      } else if (reset) {
        await request('/api/auth/reset-password', 'POST', { newPassword: password, token });
        setDone('Your password is updated. You can now sign in.');
      } else {
        await request('/api/auth/sign-in/email', 'POST', { email, password, rememberMe: values.has('rememberMe') });
        router.push('/teacher');
      }
    } catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }

  return <Shell nav={<Link className="nav-text" href="/">Join a game</Link>}>
    <section className="wrap auth-layout"><div className="panel auth-panel">
      <p className="eyebrow">Teacher accounts</p>
      <h1>{titles[mode]}</h1>
      {done ? <p role="status">{done}</p> : reset && !token
        ? <p>This reset link is missing or expired. <Link href="/account/forgot">Request another link</Link>.</p>
        : <form onSubmit={submit} className="form-grid">
          {signup && <div className="field-pair">
            <label><span>First name</span><input name="firstName" autoComplete="given-name" maxLength={50} required /></label>
            <label><span>Last name</span><input name="lastName" autoComplete="family-name" maxLength={50} required /></label>
          </div>}
          {!reset && <label><span>Email address</span><input name="email" type="email" autoComplete={forgot || signup ? 'email' : 'username'} maxLength={254} required /></label>}
          {signup && <label><span>School or university <small>(optional)</small></span><input name="school" autoComplete="organization" maxLength={120} /></label>}
          {!forgot && <Password label={reset ? 'New password' : 'Password'} create={signup || reset} />}
          {(signup || reset) && <><Password name="confirmPassword" label="Confirm password" create /><span className="muted help">Use at least 12 characters.</span></>}
          {mode === 'login' && <div className="form-options"><label className="check"><input type="checkbox" name="rememberMe" /> Remember me</label><Link href="/account/forgot">Forgot password?</Link></div>}
          <Alert>{error}</Alert>
          <button className="button primary" disabled={busy}>{busy ? 'Please wait…' : actions[mode]} <span aria-hidden="true">→</span></button>
        </form>}
      <div className="auth-footer">{mode === 'login' ? <Link href="/account/signup">Create a teacher account</Link> : <Link href="/account/login">Back to teacher login</Link>}</div>
    </div></section>
  </Shell>;
}
