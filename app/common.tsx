'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';

export async function request<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const result = await fetch(path, {
    method, cache: 'no-store',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await result.json();
  if (!result.ok) throw new RequestError(result.status, typeof data.message === 'string' ? data.message : 'Something went wrong. Please try again.');
  return data as T;
}
export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export const api = '/api/raceup';
export const message = (reason: unknown) => reason instanceof Error ? reason.message : 'Something went wrong. Please try again.';

export function Brand() {
  return <Link className="brand" href="/"><img src="/raceup.svg" alt="" width="36" height="36" /><span>Race<span className="brand-up">Up</span></span></Link>;
}

export function Shell({ children, nav }: { children: ReactNode; nav?: ReactNode }) {
  const [light, setLight] = useState(false);
  useEffect(() => {
    const enabled = localStorage.getItem('raceup-light') === 'true';
    setLight(enabled);
    document.documentElement.dataset.light = String(enabled);
  }, []);
  function toggle() {
    const enabled = !light;
    setLight(enabled);
    localStorage.setItem('raceup-light', String(enabled));
    document.documentElement.dataset.light = String(enabled);
  }
  return <>
    <a className="skip" href="#main">Skip to content</a>
    <header className="header"><div className="wrap header-row">
      <Brand />
      <nav aria-label="Main navigation">{nav}<button className="icon-button theme-toggle" type="button" onClick={toggle} aria-label={light ? 'Use dark mode' : 'Use light mode'}>{light ? '☾' : '☀'}</button></nav>
    </div></header>
    <main id="main">{children}</main>
  </>;
}

export function Alert({ children }: { children: ReactNode }) {
  return children ? <p role="alert" className="alert">{children}</p> : null;
}
