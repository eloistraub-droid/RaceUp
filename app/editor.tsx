'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { freshSlide, quizProblem, questionTypes, themes, typeLabels, type Quiz, type Slide } from '../lib/model';
import { Alert, api, message, request, Shell } from './common';
import { DisplayChoices, SlideContent } from './game-display';
import { PdfSlideImage } from './pdf-slide-image';

export function Editor({ id }: { id: string }) {
  const router = useRouter();
  const path = `${api}/quizzes/${id}`;
  const [quiz, setQuiz] = useState<Quiz>();
  const [active, setActive] = useState('');
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const state = useRef<{ quiz?: Quiz; version: number; saved: number; pending?: Promise<void> }>({ version: 0, saved: 0 });
  const drag = useRef<string>(null);
  const update = (next: Quiz) => {
    const current = state.current;
    current.quiz = next;
    current.version++;
    setQuiz(next);
    setStatus('Unsaved changes');
  };
  function flush() {
    const current = state.current;
    if (current.pending) return current.pending;
    const write = async () => {
      while (current.quiz && current.saved < current.version) {
        const { quiz: candidate, version } = current;
        if (!candidate.title.trim()) throw new Error('Give your quiz a title to save changes.');
        setStatus('Saving…');
        const { revision } = await request<{ revision: number }>(path, 'PUT', candidate);
        current.quiz = { ...current.quiz, revision };
        current.saved = version;
      }
      setStatus('All changes saved');
    };
    current.pending = write().catch((reason) => {
      setStatus('Changes not saved');
      throw reason;
    }).finally(() => { current.pending = undefined; });
    return current.pending;
  }
  useEffect(() => {
    let mounted = true;
    void request<Quiz>(path).then((saved) => {
      if (!mounted) return;
      state.current = { quiz: saved, version: 0, saved: 0 };
      setQuiz(saved); setActive(saved.slides[0]?.id ?? ''); setStatus('All changes saved');
      if (!saved.slides.length && new URLSearchParams(location.search).get('new') === 'poll') {
        const slide = freshSlide('poll');
        update({ ...saved, slides: [slide] });
        setActive(slide.id);
        history.replaceState(null, '', location.pathname);
      }
    }).catch((reason) => { if (mounted) setError(message(reason)); });
    function beforeUnload(event: BeforeUnloadEvent) {
      if (state.current.saved !== state.current.version) event.preventDefault();
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => { mounted = false; window.removeEventListener('beforeunload', beforeUnload); };
  }, [path]);
  useEffect(() => {
    if (!quiz || state.current.saved === state.current.version) return;
    const timer = setTimeout(() => void flush().then(() => setError('')).catch((reason) => setError(message(reason))), 650);
    return () => clearTimeout(timer);
  }, [quiz]);

  const position = quiz?.slides.findIndex((item) => item.id === active) ?? -1;
  const slide = quiz?.slides[position];
  function revise(values: Partial<Quiz>) {
    const current = state.current.quiz;
    if (current) update({ ...current, ...values });
  }
  function change(values: Partial<Slide>) {
    const current = state.current.quiz;
    if (current?.slides.some((item) => item.id === active)) revise({ draft: true, slides: current.slides.map((item) => item.id === active ? { ...item, ...values } : item) });
  }
  async function uploadPdfPage(jpeg: Blob) {
    setBusy(true);
    try {
      const result = await fetch(api + '/pdf-pages', { method: 'POST', body: jpeg });
      const body = await result.json();
      if (!result.ok) throw new Error(body.message ?? 'The PDF page could not be saved.');
      change({ image: body.image });
    } finally { setBusy(false); }
  }
  function add(type: Slide['type'] = 'choice') {
    const current = state.current.quiz;
    if (!current || current.slides.length >= 40) return;
    const next = freshSlide(type);
    revise({ draft: true, slides: [...current.slides, next] });
    setActive(next.id);
  }
  function move(from: string, destination: number) {
    const current = state.current.quiz;
    if (!current || destination < 0 || destination >= current.slides.length) return;
    const slides = [...current.slides];
    const index = slides.findIndex((entry) => entry.id === from);
    if (index < 0 || index === destination) return;
    const [moved] = slides.splice(index, 1);
    slides.splice(destination, 0, moved);
    revise({ slides });
  }
  async function act(work: () => Promise<void>) {
    setBusy(true); setError('');
    try { await work(); } catch (reason) { setError(message(reason)); } finally { setBusy(false); }
  }
  function publish(host: boolean) {
    return act(async () => {
      const current = state.current.quiz;
      if (!current) return;
      const problem = quizProblem(current.slides);
      if (problem) throw new Error(problem);
      if (current.draft) revise({ draft: false });
      await flush();
      if (host) {
        const game = await request<{ id: string }>(path + '/host', 'POST', {});
        router.push('/host/' + game.id);
      }
    });
  }
  return <Shell nav={<button className="button small outline" disabled={busy} onClick={() => act(async () => { await flush(); router.push('/teacher'); })}>Back to library</button>}>
    <section className="wrap page-space">
      <div className="section-heading"><div><p className="eyebrow">Quiz editor</p><h1>{quiz?.title || 'Edit quiz'}</h1><p className="muted" role="status">{status}</p></div>
        {quiz && <div className="actions"><button className="button outline" disabled={!slide || busy} onClick={() => setPreview(!preview)}>{preview ? 'Close preview' : 'Preview'}</button>
          <button className="button outline" disabled={busy} onClick={() => publish(false)}>Publish</button>
          <button className="button primary" disabled={busy} onClick={() => publish(true)}>Host game</button></div>}
      </div>
      <Alert>{error}</Alert>
      {quiz && <>
        <section className="panel quiz-settings">
          <label><span>Presentation title</span><input maxLength={100} value={quiz.title} onChange={(event) => revise({ title: event.target.value })} /></label>
          <label><span>Competition theme</span><select value={quiz.theme} onChange={(event) => revise({ theme: event.target.value as Quiz['theme'] })}>
            {themes.map((theme) => <option key={theme} value={theme}>{theme[0].toUpperCase() + theme.slice(1)}</option>)}
          </select></label>
          <label className="check"><input type="checkbox" checked={quiz.speedScoring} onChange={(event) => revise({ speedScoring: event.target.checked })} /> Speed bonus</label>
          <span className="card-meta">{quiz.draft ? 'Draft' : 'Published'}</span>
        </section>
        <div className="editor-grid">
          <aside className="panel padded slide-list" aria-label="Slides">
            <h2>Slides</h2>
            {quiz.slides.map((entry, index) => <div key={entry.id}
              className={active === entry.id ? 'slide-row selected' : 'slide-row'} draggable
              onDragStart={(event) => { drag.current = entry.id; event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', entry.id); }}
              onDragEnd={() => { drag.current = null; }}
              onDragOver={(event) => { if (drag.current) event.preventDefault(); }}
              onDrop={(event) => { event.preventDefault(); if (drag.current) move(drag.current, index); drag.current = null; }}>
              <button type="button" aria-current={entry.id === active ? 'true' : undefined} onClick={() => setActive(entry.id)}><span>{index + 1}. {entry.title || 'Untitled slide'}</span><small>{typeLabels[entry.type]}</small></button>
              {active === entry.id && <div className="slide-order">
                <button className="icon-button" aria-label="Move slide up" disabled={index === 0} onClick={() => move(entry.id, index - 1)}>↑</button>
                <button className="icon-button" aria-label="Move slide down" disabled={index === quiz.slides.length - 1} onClick={() => move(entry.id, index + 1)}>↓</button>
              </div>}
            </div>)}
            <button className="button outline" disabled={quiz.slides.length >= 40} onClick={() => add()}>+ Add slide</button>
          </aside>
          {slide ? preview
            ? <section className="panel padded preview" data-theme={quiz.theme}>
                <div className="section-heading"><h2>Slide preview</h2><span className="card-meta">Slide {position + 1} / {quiz.slides.length}</span></div>
                <SlideContent slide={slide} />
                <DisplayChoices slide={slide} />
                {slide.type === 'short' && <p>Accepted answers: {slide.accepted.filter(Boolean).join(', ') || 'Add an accepted answer in the editor.'}</p>}
                {slide.explanation && <p>{slide.explanation}</p>}
                <div className="actions preview-actions">
                  <button className="button outline" disabled={position === 0} onClick={() => setActive(quiz.slides[position - 1].id)}>Previous slide</button>
                  <button className="button primary" disabled={position === quiz.slides.length - 1} onClick={() => setActive(quiz.slides[position + 1].id)}>Next slide</button>
                </div>
              </section>
            : <section className="panel padded slide-fields form-grid">
              <div className="section-heading"><h2>Edit slide</h2><div className="actions">
                <button className="button small outline" disabled={quiz.slides.length >= 40} onClick={() => {
                  const next = { ...slide, id: crypto.randomUUID() };
                  revise({ draft: true, slides: quiz.slides.flatMap((entry) => entry.id === slide.id ? [entry, next] : [entry]) });
                  setActive(next.id);
                }}>Duplicate slide</button>
                <button className="button small danger" onClick={() => {
                  const slides = quiz.slides.filter((entry) => entry.id !== slide.id);
                  revise({ draft: true, slides }); setActive(slides[0]?.id ?? '');
                }}>Delete slide</button>
              </div></div>
              <div className="field-pair">
                <label><span>Slide type</span><select value={slide.type} onChange={(event) => {
                  const type = event.target.value as Slide['type'];
                  const next = freshSlide(type);
                  change({ type, choices: next.choices, correct: [], accepted: [], anonymous: false, liveResults: false });
                }}>{questionTypes.map((type) => <option key={type} value={type}>{typeLabels[type]}</option>)}</select></label>
                <label><span>Slide title</span><input value={slide.title} maxLength={160} onChange={(event) => change({ title: event.target.value })} /></label>
              </div>
              <label><span>Description</span><textarea value={slide.description} maxLength={1200} onChange={(event) => change({ description: event.target.value })} /></label>
              {slide.type === 'short' && <label><span>Accepted answers (one per line)</span><textarea value={slide.accepted.join('\n')} onChange={(event) => change({ accepted: event.target.value.split('\n').slice(0, 8).map((entry) => entry.slice(0, 140)) })} /></label>}
              {!['short', 'info'].includes(slide.type) && <fieldset className="choices"><legend>Answer choices</legend>
                {slide.choices.map((choice, index) => <div className="choice-row" key={index}>
                  <label><span>Choice {index + 1}</span><input value={choice} readOnly={slide.type === 'true-false'} maxLength={160}
                    onChange={(event) => change({ choices: slide.choices.map((entry, option) => option === index ? event.target.value : entry) })} /></label>
                  {slide.type !== 'poll' && <label className="check"><input name={slide.type === 'multiple' ? undefined : 'answer-key'} type={slide.type === 'multiple' ? 'checkbox' : 'radio'}
                    aria-label={`Mark choice ${index + 1} correct`} checked={slide.correct.includes(index)} onChange={() => change({ correct: slide.type === 'multiple'
                      ? slide.correct.includes(index) ? slide.correct.filter((entry) => entry !== index) : [...slide.correct, index] : [index] })} /> Correct</label>}
                  {slide.type !== 'true-false' && <button className="icon-button" aria-label={`Remove choice ${index + 1}`} disabled={slide.choices.length <= 2} onClick={() => change({
                    choices: slide.choices.filter((_, option) => option !== index),
                    correct: slide.correct.filter((option) => option !== index).map((option) => option > index ? option - 1 : option),
                  })}>×</button>}
                </div>)}
                {slide.type !== 'true-false' && <button className="button small outline" disabled={slide.choices.length >= 6} onClick={() => change({ choices: [...slide.choices, ''] })}>+ Add choice</button>}
              </fieldset>}
              {slide.type !== 'info' && <div className="field-pair">
                <label><span>Time limit (seconds)</span><input type="number" min={5} max={600} value={slide.seconds} onChange={(event) => change({ seconds: event.target.valueAsNumber || 0 })} /></label>
                {slide.type !== 'poll' && <label><span>Maximum base points</span><input type="number" min={0} max={10000} value={slide.points} onChange={(event) => change({ points: event.target.valueAsNumber || 0 })} /></label>}
              </div>}
              {slide.type === 'poll' && <div className="field-pair"><label className="check"><input type="checkbox" checked={slide.anonymous} onChange={(event) => change({ anonymous: event.target.checked })} /> Anonymous votes</label>
                <label className="check"><input type="checkbox" checked={slide.liveResults} onChange={(event) => change({ liveResults: event.target.checked })} /> Show students live results</label></div>}
              {slide.type !== 'info' && <label><span>Answer explanation</span><textarea maxLength={1200} value={slide.explanation} onChange={(event) => change({ explanation: event.target.value })} /></label>}
              <div className="field-pair">
                <PdfSlideImage key={slide.id} image={slide.image} busy={busy} onUpload={uploadPdfPage} onRemove={() => change({ image: '' })} />
                <div><label><span>Slide background</span><input type="color" value={slide.accent || '#6c52d2'} onChange={(event) => change({ accent: event.target.value })} /></label>
                  {slide.accent && <button className="button small outline" onClick={() => change({ accent: '' })}>Use theme color</button>}</div>
              </div>
            </section>
            : <div className="panel empty"><h2>Your presentation starts here</h2><p>Add a slide, then choose a question or presentation type.</p><button className="button primary" onClick={() => add()}>Add your first slide</button></div>}
        </div>
      </>}
    </section>
  </Shell>;
}
