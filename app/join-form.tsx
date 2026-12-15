'use client';
import { useRef, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Alert, api, message, request } from './common';

export function JoinForm() {
  const params = useSearchParams();
  const router = useRouter();
  const nickname = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState(() => (params.get('code') ?? '').toUpperCase().slice(0, 6));
  const [showName, setShowName] = useState(Boolean(code));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function join(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (!showName) {
      setShowName(true);
      requestAnimationFrame(() => nickname.current?.focus());
      return;
    }
    setBusy(true);
    try {
      const { id } = await request<{ id: string }>(api + '/join', 'POST', { code, nickname: nickname.current?.value.trim() });
      router.push('/play/' + id);
    } catch (reason) {
      setError(message(reason));
      setBusy(false);
    }
  }

  return <form onSubmit={join} className="join-form">
    <div className="join-row">
      <label><span>Game code</span><input placeholder="ABC234" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={6} minLength={6} pattern="[23456789A-HJ-NP-Z]{6}" title="Six letters or numbers from the host" required value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} /></label>
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Joining…' : showName ? 'Join game' : 'Enter game code'} <span aria-hidden="true">→</span></button>
    </div>
    {showName && <label className="nickname"><span>Nickname</span><input ref={nickname} maxLength={24} placeholder="What should we call you?" required autoComplete="nickname" /></label>}
    <Alert>{error}</Alert>
  </form>;
}
