import { Suspense } from 'react';
import Link from 'next/link';
import { Brand, Shell } from './common';
import { JoinForm } from './join-form';

export default function Home() {
  return <Shell nav={<><a className="nav-text" href="#how">How it works</a><Link className="nav-text" href="/account/login">Teacher login</Link><Link className="button small outline" href="/account/signup">Teacher sign-up</Link></>}>
    <section className="hero">
      <div className="wrap hero-layout">
        <div className="hero-copy">
          <p className="eyebrow"><span className="live-dot" /> Live classroom competition</p>
          <h1>Ready, set,<br /><em>RaceUp.</em></h1>
          <p className="lede">Turn lessons into live quizzes, polls, and a little friendly competition.</p>
          <Suspense fallback={<div className="join-form">Loading join form…</div>}><JoinForm /></Suspense>
          <p className="join-note">No student account needed.</p>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="track-grid" />
          <div className="orbit orbit-outer" /><div className="orbit orbit-mid" /><div className="orbit orbit-inner" />
          <div className="lane-checker" />
          <div className="race-streak streak-one" /><div className="race-streak streak-two" /><div className="race-streak streak-three" />
          <div className="hero-mark"><i /><i /><i /></div>
          <div className="track-label"><span /> RACEUP LIVE <span /></div>
        </div>
      </div>
    </section>
    <section id="how" className="wrap how">
      <div className="section-heading"><h2>How it works</h2><Link href="/account/signup" className="button outline">Create a teacher account <span aria-hidden="true">↗</span></Link></div>
      <div className="how-grid">
        <article><span aria-hidden="true" className="how-icon violet">✦</span><h3>Build your race</h3><p>Mix quiz questions, polls, and presentation slides in the teacher editor.</p></article>
        <article><span aria-hidden="true" className="how-icon green">⎆</span><h3>Share the code</h3><p>Students join on their own devices with a six-character code and a nickname.</p></article>
        <article><span aria-hidden="true" className="how-icon peach">↗</span><h3>Play together</h3><p>Run the game live, see answers come in, and reveal the leaderboard.</p></article>
      </div>
    </section>
    <footer className="wrap footer"><Brand /><Link href="/account/login">Teacher login</Link></footer>
  </Shell>;
}
