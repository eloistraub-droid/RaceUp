'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { History, Quiz, QuizSummary, Report } from '../lib/model';
import { Alert, api, message, request, RequestError, Shell } from './common';
import { Bars, Leaderboard } from './game-display';

export function Dashboard() {
  const router = useRouter();
  const [quizzes, setQuizzes] = useState<QuizSummary[]>();
  const [history, setHistory] = useState<History[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [tab, setTab] = useState('quizzes');

  async function load() {
    try {
      const [library, games] = await Promise.all([request<QuizSummary[]>(api + '/quizzes'), request<History[]>(api + '/host')]);
      setQuizzes(library);
      setHistory(games);
    } catch (reason) {
      if (reason instanceof RequestError && reason.status === 401) router.replace('/account/login');
      else setError(message(reason));
    }
  }
  useEffect(() => { void load(); }, []);

  async function act(work: () => Promise<void>) {
    setBusy(true); setError('');
    try { await work(); } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  }
  const visible = quizzes?.filter((quiz) => quiz.title.toLowerCase().includes(query.trim().toLowerCase()) &&
    (filter === 'all' || (filter === 'draft' ? quiz.draft : !quiz.draft)));
  if (sort === 'title') visible?.sort((a, b) => a.title.localeCompare(b.title));

  return <Shell nav={<button className="button small outline" disabled={busy} onClick={() => act(async () => {
    await request('/api/auth/sign-out', 'POST', {}); router.push('/');
  })}>Log out</button>}>
    <section className="wrap page-space">
      <div className="section-heading"><div><p className="eyebrow">Teacher dashboard</p><h1>Classroom library</h1></div>
        <div className="actions">
          <button className="button outline" disabled={busy} onClick={() => act(async () => {
            const quiz = await request<Quiz>(api + '/quizzes', 'POST', { title: 'Untitled poll' });
            router.push('/teacher/quiz/' + quiz.id + '?new=poll');
          })}>New poll</button>
          <button className="button primary" disabled={busy} onClick={() => act(async () => {
            const quiz = await request<Quiz>(api + '/quizzes', 'POST', {});
            router.push('/teacher/quiz/' + quiz.id);
          })}>+ New quiz</button>
        </div>
      </div>
      <div className="toolbar">
        <button className={tab === 'quizzes' ? 'tab active' : 'tab'} aria-pressed={tab === 'quizzes'} onClick={() => setTab('quizzes')}>Quizzes &amp; polls</button>
        <button className={tab === 'games' ? 'tab active' : 'tab'} aria-pressed={tab === 'games'} onClick={() => setTab('games')}>Game history</button>
      </div>
      <Alert>{error}</Alert>
      {tab === 'quizzes' ? <>
        <div className="filter-bar">
          <label><span>Search library</span><input type="search" placeholder="Search by title" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
          <label><span>Status</span><select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All quizzes</option><option value="draft">Drafts</option><option value="published">Published</option></select></label>
          <label><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="recent">Recently updated</option><option value="title">Title</option></select></label>
        </div>
        {!visible ? <p role="status">Loading library…</p> : visible.length === 0
          ? <div className="panel empty"><h2>{quizzes?.length ? 'No matching quizzes' : 'Your library is empty'}</h2><p>{quizzes?.length ? 'Try another search or status.' : 'Create a quiz or poll to get started.'}</p></div>
          : <div className="library-grid">{visible.map((quiz) => <article className="panel quiz-card" key={quiz.id} data-theme={quiz.theme}>
            <div className="quiz-art" aria-hidden="true"><span>↗</span></div>
            <div className="quiz-body"><p className="card-meta">{quiz.draft ? 'Draft' : 'Published'} · {quiz.count} {quiz.count === 1 ? 'slide' : 'slides'}</p>
            <h2>{quiz.title}</h2><div className="actions">
              <Link className="button small outline" href={'/teacher/quiz/' + quiz.id}>Edit<span className="sr-only"> {quiz.title}</span></Link>
              {!quiz.draft && <button className="button small primary" disabled={busy} onClick={() => act(async () => {
                const game = await request<{ id: string }>(`${api}/quizzes/${quiz.id}/host`, 'POST', {});
                router.push('/host/' + game.id);
              })}>Host game</button>}
              <button className="button small outline" disabled={busy} onClick={() => act(async () => {
                await request(`${api}/quizzes/${quiz.id}/duplicate`, 'POST', {}); await load();
              })}>Duplicate<span className="sr-only"> {quiz.title}</span></button>
              <button className="button small danger" disabled={busy} onClick={() => {
                if (window.confirm(`Delete “${quiz.title}” from your library?`)) void act(async () => {
                  await request(`${api}/quizzes/${quiz.id}`, 'DELETE'); await load();
                });
              }}>Delete<span className="sr-only"> {quiz.title}</span></button>
            </div></div>
          </article>)}</div>}
      </> : <div className="panel history">
        {history.length === 0 ? <p>Games you host will appear here.</p> : history.map((game) =>
          <div className="history-row" key={game.id}><div><h2>{game.title}</h2>
            <p className="muted">{new Date(game.created).toLocaleDateString()} · {game.phase === 'finished' ? 'Completed' : 'In progress'}</p></div>
            <Link className="button small outline" href={game.phase === 'finished' ? '/teacher/results/' + game.id : '/host/' + game.id}>
              {game.phase === 'finished' ? 'View results' : 'Return to game'}<span className="sr-only"> for {game.title}</span>
            </Link>
          </div>)}
      </div>}
    </section>
  </Shell>;
}

export function Results({ id }: { id: string }) {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState('');
  const [player, setPlayer] = useState('');
  useEffect(() => { void request<Report>(`${api}/host/${id}/report`).then(setReport).catch((reason) => setError(message(reason))); }, [id]);
  return <Shell nav={<Link className="nav-text" href="/teacher">Teacher dashboard</Link>}>
    <section className="wrap page-space">
      <p className="eyebrow">Saved competition results</p><h1>{report?.title ?? 'Game results'}</h1>
      <Alert>{error}</Alert>
      {!report && !error && <p role="status">Loading results…</p>}
      {report && <>
        <p className="muted">Finished {new Date(report.ended).toLocaleString()}</p>
        <div className="results-grid">
          <section className="panel padded"><h2>Final standings</h2><Leaderboard board={report.board} /></section>
          <section className="panel padded"><h2>Student performance</h2>
            <label><span>Participant</span><select value={player} onChange={(event) => setPlayer(event.target.value)}>
              <option value="">Select a participant</option>{report.board.map((entry) => <option key={entry.id} value={entry.id}>{entry.nickname}</option>)}
            </select></label>
            {player && <ul className="response-list">{report.slides.filter((slide) => slide.type !== 'info').map((slide) => {
              const response = report.responses.find((item) => item.participant === player && item.question === slide.id);
              const answer = typeof response?.answer === 'string' ? response.answer : response?.answer.map((index) => slide.choices[index]).join(', ');
              return <li key={slide.id}><strong>{slide.title}</strong><span>{slide.anonymous ? 'Anonymous poll' : response ? `${answer} · ${response.points} pts` : 'No response'}</span></li>;
            })}</ul>}
          </section>
        </div>
        {report.slides.some((slide) => slide.type === 'poll') && <section className="panel padded poll-reports"><h2>Poll results</h2>
          {report.slides.filter((slide) => slide.type === 'poll').map((slide) => <div key={slide.id}><h3>{slide.title}</h3>
            <Bars labels={slide.choices} counts={slide.tallies} total={slide.tallies.reduce((total, count) => total + count, 0)} /></div>)}
        </section>}
      </>}
    </section>
  </Shell>;
}
