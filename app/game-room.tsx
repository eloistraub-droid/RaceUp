'use client';
import Link from 'next/link';
import QRCode from 'qrcode';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import type { Answer, HostAction, PublicSlide, View } from '../lib/model';
import { Alert, api, message, request, Shell } from './common';
import { Bars, DisplayChoices, Leaderboard, Podium, SlideContent } from './game-display';

function useLive(path: string) {
  const [view, setView] = useState<View>();
  const [connection, setConnection] = useState('Connecting…');
  const [error, setError] = useState('');
  useEffect(() => {
    let disposed = false;
    let stream: EventSource | undefined;
    function receive(next: View) {
      if (!disposed) setView((previous) => !previous || previous.now <= next.now ? next : previous);
    }
    void request<View>(path).then((initial) => {
      if (disposed) return;
      receive(initial);
      stream = new EventSource(path + '/events');
      stream.onopen = () => setConnection('');
      stream.onmessage = (event) => { receive(JSON.parse(event.data) as View); setConnection(''); };
      stream.onerror = () => setConnection('Reconnecting…');
      stream.addEventListener('unavailable', (event: MessageEvent<string>) => {
        setError(JSON.parse(event.data) as string);
        setConnection('');
        stream?.close();
      });
    }).catch((reason) => { if (!disposed) { setError(message(reason)); setConnection(''); } });
    return () => { disposed = true; stream?.close(); };
  }, [path]);
  return { view, setView, connection, error };
}

function JoinTicket({ code }: { code: string }) {
  const [qr, setQr] = useState('');
  const [feedback, setFeedback] = useState('');
  const [url, setUrl] = useState('');
  useEffect(() => {
    let disposed = false;
    const link = new URL('/', location.origin);
    link.searchParams.set('code', code);
    setUrl(link.href);
    void QRCode.toDataURL(link.href, { width: 180, margin: 2, errorCorrectionLevel: 'M' })
      .then((data) => { if (!disposed) setQr(data); })
      .catch(() => { if (!disposed) setFeedback('The QR code could not be generated. Share the game code above.'); });
    return () => { disposed = true; };
  }, [code]);
  return <div className="ticket">
    <div className="ticket-info">
      <p>Game code</p>
      <strong className="game-code" data-testid="game-code">{code}</strong>
      <div className="actions">
        <button className="button small outline" onClick={async () => {
          try { await navigator.clipboard.writeText(url); setFeedback('Join link copied.'); }
          catch { setFeedback('Share the game code or use the join link.'); }
        }}>Copy join link</button>
        {url && <a href={url}>Open student join link</a>}
      </div>
      <span role="status">{feedback}</span>
    </div>
    {qr && <img src={qr} width={158} height={158} alt="QR code for joining this game" />}
  </div>;
}

function Timer({ view }: { view: View }) {
  const [tick, setTick] = useState(Date.now);
  const offset = useState(() => Date.now() - view.now)[0];
  useEffect(() => {
    if (!view.deadline) return;
    setTick(Date.now());
    const timer = setInterval(() => setTick(Date.now()), 150);
    return () => clearInterval(timer);
  }, [view.deadline]);
  if (view.phase !== 'question' && view.phase !== 'paused') return null;
  const remaining = view.deadline ? Math.max(0, view.deadline + offset - tick) : view.remaining ?? 0;
  const total = (view.slide?.seconds ?? 1) * 1000;
  const seconds = Math.min(Math.ceil(remaining / 1000), Math.ceil(total / 1000));
  return <div className="timer" role="timer" aria-label={view.phase === 'paused' ? `Paused with ${seconds} seconds left` : `${seconds} seconds left`}
    style={{ '--amount': `${Math.min(1, remaining / total) * 100}%` } as CSSProperties}>
    <div className="timer-track" aria-hidden="true"><i /></div>
    <div className="timer-reading"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></svg><strong data-testid="timer-value">{seconds}s</strong><span>{view.phase === 'paused' ? 'Paused' : 'Time remaining'}</span></div>
  </div>;
}

function AnswerForm({ slide, view, send }: { slide: PublicSlide; view: View; send: (answer: Answer) => Promise<void> }) {
  const [selection, setSelection] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const answered = view.me?.answered || saved;
  const active = view.phase === 'question' && !answered && !busy;
  const answer = view.me?.answer;
  const choices = Array.isArray(answer) ? answer : selection;
  if (slide.type === 'info') return null;
  const needsConfirmation = slide.type === 'multiple' || slide.type === 'short';
  async function submit(value: Answer) {
    if (!active || pending.current) return;
    pending.current = true;
    setBusy(true); setError('');
    try { await send(value); setSaved(true); }
    catch (reason) { setError(message(reason)); }
    finally { pending.current = false; setBusy(false); }
  }
  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (slide.type === 'short' && text.trim()) void submit(text);
    if (slide.type === 'multiple' && selection.length) void submit(selection);
  }
  return <form onSubmit={submitForm} className="answer-form">
    {slide.type === 'short' ? <label><span>Your answer</span><input maxLength={140} value={typeof answer === 'string' ? answer : text}
      disabled={!active} onChange={(event) => setText(event.target.value)} /></label>
      : <fieldset><legend>{slide.type === 'multiple' ? 'Select all that apply' : 'Choose one answer'}</legend><div className="answer-grid">
        {slide.choices.map((choice, index) => <button className="answer-choice" type="button" key={index} data-choice={index}
          data-correct={slide.correct?.includes(index) || undefined} aria-pressed={choices.includes(index)} disabled={!active}
          data-incorrect={view.phase === 'reveal' && slide.type !== 'poll' && !slide.correct?.includes(index) && Array.isArray(answer) && answer.includes(index) || undefined}
          onClick={() => {
            if (slide.type === 'multiple') {
              setSelection((selected) => selected.includes(index) ? selected.filter((entry) => entry !== index) : [...selected, index]);
            } else {
              setSelection([index]);
              void submit([index]);
            }
          }}>
          <b aria-hidden="true">{String.fromCharCode(65 + index)}</b><span>{choice}</span>{slide.correct?.includes(index) && <strong>✓ Correct</strong>}{view.phase === 'reveal' && slide.type !== 'poll' && !slide.correct?.includes(index) && Array.isArray(answer) && answer.includes(index) && <strong>× Incorrect</strong>}
        </button>)}
      </div></fieldset>}
    <Alert>{error}</Alert>
    {(view.phase === 'question' || view.phase === 'paused') && (answered
      ? <p className="answer-status" role="status">Answer locked in.</p>
      : needsConfirmation && <button type="submit" className="button primary" disabled={!active || (slide.type === 'short' ? !text.trim() : !selection.length)}>
        {busy ? 'Submitting…' : 'Lock in answer'} <span aria-hidden="true">→</span></button>)}
    {view.phase === 'reveal' && <>
      <p className="answer-status" role="status">{view.me?.earned === undefined ? 'No answer submitted.' : slide.type === 'poll' ? 'Vote recorded.'
        : view.me.correct ? `Correct! +${view.me.earned.toLocaleString()} points` : 'Incorrect. +0 points'}</p>
      {slide.accepted && slide.type === 'short' && <p>Accepted answers: {slide.accepted.join(', ')}</p>}
      {slide.explanation && <p>{slide.explanation}</p>}
    </>}
  </form>;
}

export function GameRoom({ id, host }: { id: string; host: boolean }) {
  const path = `${api}/${host ? 'host' : 'play'}/${id}`;
  const { view, setView, connection, error: connectionError } = useLive(path);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function act(action: HostAction['action'], participantId?: string) {
    if (!view) return;
    setBusy(true); setError('');
    try {
      const next = await request<View>(path + '/control', 'POST', { action, participantId, phase: view.phase, position: view.position });
      setView((previous) => !previous || previous.now <= next.now ? next : previous);
    } catch (reason) { setError(message(reason)); }
    finally { setBusy(false); }
  }
  const phase = view?.phase;
  const preview = Boolean(view?.previewUntil);
  return <Shell nav={host ? <Link className="nav-text" href="/teacher">Teacher dashboard</Link> : <Link className="nav-text" href="/">Join a game</Link>}>
    <section className="room" data-theme={view?.theme}>
      <div className="wrap page-space">
        {connection && <p className="connection" role="status">{connection}</p>}
        <Alert>{connectionError || error}</Alert>
        {connectionError ? <Link className="button outline" href={host ? '/account/login' : '/'}>{host ? 'Teacher login' : 'Back to join'}</Link> : view && <>
          <div className="section-heading room-heading"><div><p className="eyebrow"><span className="live-dot" /> {host ? 'Host screen' : view.me?.nickname}</p><h1>{view.title}</h1></div>
            {phase !== 'lobby' && phase !== 'finished' && <p className="card-meta">Slide {view.position + 1} / {view.total}</p>}
            {!host && phase !== 'lobby' && view.me && <div className="score-chip"><strong>{view.me.points.toLocaleString()} pts</strong><span>Rank #{view.me.rank}</span></div>}
          </div>
          {phase === 'lobby' ? host ? <div className="lobby-grid">
            <section className="panel padded"><h2>Join this race</h2>{view.code && <JoinTicket code={view.code} />}</section>
            <section className="panel padded lobby-controls">
              <h2>Waiting lobby</h2>
              <p className="muted" role="status">{view.connected} connected · {view.participantCount} joined</p>
              <div className="actions"><button className="button primary" disabled={busy} onClick={() => act('start')}>Start game <span aria-hidden="true">→</span></button>
                <button className="button danger" disabled={busy} onClick={() => { if (confirm('End this competition?')) void act('end'); }}>End game</button></div>
            </section>
            <section className="panel padded lobby-players" aria-labelledby="lobby-players-heading">
              <h2 id="lobby-players-heading">Players</h2>
              {view.participants?.length ? <ul className="lobby-player-list" role="list">
                {view.participants.map((player) => <li className="lobby-player" key={player.id}>
                  <div className="lobby-player-name"><strong>{player.nickname}</strong>{!player.online && <small>Offline</small>}</div>
                  <button className="icon-button lobby-remove" aria-label={`Remove ${player.nickname}`} title="Remove player"
                    disabled={busy} onClick={() => act('remove', player.id)}>×</button>
                </li>)}
              </ul> : <p className="muted">Player names will appear here as they join.</p>}
            </section>
          </div> : <section className="panel empty waiting"><span className="waiting-ring" aria-hidden="true" /><h2>You’re in, {view.me?.nickname}!</h2><p>Waiting for your teacher to start the race.</p></section>
          : phase === 'finished' ? <section className="panel padded final"><h2>Final results</h2><Podium board={view.board} /><Leaderboard board={view.board} />
            {host && <Link className="button primary" href={'/teacher/results/' + id}>Review saved results</Link>}</section>
          : <div className={host ? 'live-grid' : 'player-layout'}>
            <section className="panel padded live-stage" data-question={Boolean(view.slide && phase !== 'leaderboard') || undefined}>
              {phase === 'leaderboard' ? <><h2>Leaderboard</h2><Leaderboard board={view.board} /></> : view.slide && <>
                <div key={view.slide.id} className="live-question" data-preview={preview || undefined}>
                  <SlideContent slide={view.slide} imageEndpoint={path + '/pdf-pages'} />
                  {preview && <p className="preview-status" role="status">Read the question. Answers are coming up.</p>}
                </div>
                {!preview && <div className="live-answers">
                  <Timer key={view.slide.id} view={view} />
                  {view.advanceAt && <p className="auto-advance-note" role="status">
                    Everyone answered. {view.position + 1 === view.total ? 'Final results are next.' : 'Next slide starts shortly.'}
                  </p>}
                  {host && <DisplayChoices slide={view.slide} />}
                  {host && phase === 'reveal' && view.slide.type === 'short' && <p>Accepted answers: {view.slide.accepted?.join(', ')}</p>}
                  {host && phase === 'reveal' && view.slide.explanation && <p>{view.slide.explanation}</p>}
                  {!host && <AnswerForm key={view.slide.id} slide={view.slide} view={view} send={async (answer) => {
                    await request(path + '/answer', 'POST', { questionId: view.slide?.id, answer });
                  }} />}
                  {!host && view.tallies && view.slide.type === 'poll' && <section className="poll-results"><h3>Poll results</h3><p>{view.responses} votes from {view.participantCount} participants</p>
                    <Bars labels={view.slide.choices} counts={view.tallies} total={view.responses} /></section>}
                </div>}
              </>}
            </section>
            {host && <section className="panel padded game-controls">
              <h2>Game controls</h2><p role="status" className="muted">{view.responses} of {view.participantCount} submitted · {view.connected} connected</p>
              <div className="actions">
                {phase === 'question' && !preview && <button className="button outline" disabled={busy} onClick={() => act('pause')}>Pause</button>}
                {phase === 'paused' && <button className="button outline" disabled={busy} onClick={() => act('resume')}>Resume</button>}
                {((phase === 'question' && !preview) || phase === 'paused') && <button className="button primary" disabled={busy} onClick={() => act('reveal')}>{view.slide?.type === 'poll' ? 'Close voting' : 'Reveal answer'}</button>}
                {phase === 'reveal' && <button className="button outline" disabled={busy} onClick={() => act('leaderboard')}>Show leaderboard</button>}
                {(phase === 'reveal' || phase === 'leaderboard') && <button className="button primary" disabled={busy} onClick={() => act('next')}>{view.position + 1 === view.total ? 'Finish race' : 'Next slide'}</button>}
                <button className="button danger" disabled={busy} onClick={() => { if (confirm('End this competition?')) void act('end'); }}>End game</button>
              </div>
              {!preview && view.tallies && view.slide && view.slide.type !== 'info' && view.slide.type !== 'short' && <div className="poll-results">
                <h3>{view.slide.type === 'poll' ? 'Poll results' : 'Answer breakdown'}</h3>
                <Bars labels={view.slide.choices} counts={view.tallies} total={view.responses} />
              </div>}
            </section>}
          </div>}
        </>}
      </div>
    </section>
  </Shell>;
}
