import { randomInt } from 'node:crypto';
import type { Answer, Phase, PublicSlide, Rank, Slide } from './model';

const codeAlphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const gameCode = () => Array.from({ length: 6 }, () => codeAlphabet[randomInt(codeAlphabet.length)]).join('');
export const phaseAt = (phase: Phase, deadline: number | null, now: number): Phase =>
  phase === 'question' && deadline !== null && now >= deadline ? 'reveal' : phase;

export function publicSlide(slide: Slide, closed: boolean): PublicSlide {
  const { correct, accepted, explanation, ...safe } = slide;
  if (!closed) return safe;
  return { ...safe, correct, accepted: accepted.filter((answer) => answer.trim()), explanation };
}
const normalize = (answer: string) => answer.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

export function grade(slide: Slide, answer: Answer, elapsedMs: number, speed: boolean) {
  if (slide.type === 'info') return null;
  if (slide.type === 'short') {
    if (typeof answer !== 'string') return null;
  } else if (!Array.isArray(answer) || !answer.length || new Set(answer).size !== answer.length ||
      answer.some((index) => index < 0 || index >= slide.choices.length) ||
      (slide.type !== 'multiple' && answer.length !== 1)) return null;
  if (slide.type === 'poll') return { correct: null, points: 0 };
  const correct = typeof answer === 'string'
    ? slide.accepted.some((accepted) => normalize(accepted) === normalize(answer))
    : answer.length === slide.correct.length && answer.every((index) => slide.correct.includes(index));
  const fraction = Math.max(0, Math.min(1, 1 - elapsedMs / (slide.seconds * 1000)));
  const bonus = speed ? Math.round(slide.points * 0.25 * fraction) : 0;
  return { correct, points: correct ? slide.points + bonus : 0 };
}

type Scored = Omit<Rank, 'rank' | 'change'> & { previous: number };
export function leaderboard(students: Scored[]): Rank[] {
  const ordered = (key: 'points' | 'previous') => [...students].sort((a, b) => b[key] - a[key]);
  const previousRanks = new Map(ordered('previous').map((student, index) => [student.id, index + 1]));
  return ordered('points').map(({ id, nickname, points }, index) => ({
    id, nickname, points, rank: index + 1, change: previousRanks.get(id)! - (index + 1),
  }));
}
