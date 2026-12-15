import type { CSSProperties } from 'react';
import type { PublicSlide, Rank } from '../lib/model';
import { pdfPageId, typeLabels } from '../lib/model';

export function Bars({ labels, counts, total }: { labels: string[]; counts: number[]; total: number }) {
  return <div className="bars">
    {labels.map((label, index) => {
      const count = counts[index] ?? 0;
      const percent = total ? Math.round(count / total * 100) : 0;
      return <div key={index} className="bar-item"><div className="bar-label"><strong>{label}</strong><span>{count} · {percent}%</span></div>
        <div className="bar-track" style={{ '--amount': `${percent}%`, '--index': index } as CSSProperties} aria-hidden="true"><i /></div></div>;
    })}
  </div>;
}
export function Leaderboard({ board }: { board: Rank[] }) {
  if (!board.length) return <p className="muted">No participants yet.</p>;
  return <ol className="leaderboard">{board.map((entry) => <li key={entry.id}>
    <span className="rank">{entry.rank}</span><strong>{entry.nickname}</strong>
    {entry.change !== 0 && <span className={entry.change > 0 ? 'rank-up' : 'rank-down'} aria-label={entry.change > 0 ? `Up ${entry.change} places` : `Down ${-entry.change} places`}>
      {entry.change > 0 ? '↑' : '↓'}{Math.abs(entry.change)}
    </span>}
    <span className="points">{entry.points.toLocaleString()} pts</span>
  </li>)}</ol>;
}
export function Podium({ board }: { board: Rank[] }) {
  return <div className="podium">{board.slice(0, 3).map((entry) => <article key={entry.id} className={`podium-place place-${entry.rank}`}>
    <p className="podium-rank">{entry.rank}</p><h3>{entry.nickname}</h3><p>{entry.points.toLocaleString()} pts</p>
  </article>)}</div>;
}
export function SlideImage({ image, endpoint = '/api/raceup/pdf-pages', alt }: {
  image: string; endpoint?: string; alt: string;
}) {
  if (!image) return null;
  const id = pdfPageId(image);
  return <img className="slide-image" src={id ? `${endpoint}/${id}` : image} referrerPolicy="no-referrer" alt={alt} />;
}

export function SlideContent({ slide, imageEndpoint }: { slide: PublicSlide; imageEndpoint?: string }) {
  return <div className="slide-content" style={slide.accent ? { '--slide-accent': slide.accent } as CSSProperties : undefined}>
    <p className="eyebrow">{typeLabels[slide.type]}</p><h2>{slide.title || 'Untitled slide'}</h2>
    {slide.description && <p className="description">{slide.description}</p>}
    <SlideImage image={slide.image} endpoint={imageEndpoint} alt={pdfPageId(slide.image) ? `PDF page for ${slide.title || 'this slide'}` : ''} />
  </div>;
}
export function DisplayChoices({ slide }: { slide: PublicSlide }) {
  if (['short', 'info'].includes(slide.type)) return null;
  return <div className="answer-grid host-answers">
    {slide.choices.map((choice, index) => <div className="answer-choice" data-choice={index} key={index} data-correct={slide.correct?.includes(index) || undefined}>
      <b>{String.fromCharCode(65 + index)}</b><span>{choice || `Choice ${index + 1}`}</span>
      {slide.correct?.includes(index) && <strong>Correct</strong>}
    </div>)}
  </div>;
}
