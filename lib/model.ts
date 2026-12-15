import { z } from 'zod';

export const themes = ['orbit', 'lagoon', 'ember'] as const;
export const questionTypes = ['choice', 'true-false', 'poll', 'short', 'multiple', 'info'] as const;
export const typeLabels: Record<(typeof questionTypes)[number], string> = {
  choice: 'Multiple choice', 'true-false': 'True or false', poll: 'Poll',
  short: 'Short answer', multiple: 'Multiple select', info: 'Information',
};

const pdfPagePrefix = 'pdf-page:';
export const pdfPageMaxBytes = 600_000;

export function pdfPageId(value: string) {
  if (!value.startsWith(pdfPagePrefix)) return null;
  const id = value.slice(pdfPagePrefix.length);
  return z.uuid().safeParse(id).success ? id : null;
}
export const pdfPageReference = (id: string) => pdfPagePrefix + id;

const imageUrl = z.string().max(1200).refine((value) => {
  if (!value || pdfPageId(value)) return true;
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
}, 'Choose a valid PDF page.');
export const slideSchema = z.object({
  id: z.uuid(),
  type: z.enum(questionTypes),
  title: z.string().max(160),
  description: z.string().max(1200),
  choices: z.array(z.string().max(160)).max(6),
  correct: z.array(z.number().int().min(0).max(5)).max(6),
  accepted: z.array(z.string().max(140)).max(8),
  seconds: z.number().int().min(5).max(600),
  points: z.number().int().min(0).max(10000),
  explanation: z.string().max(1200),
  image: imageUrl,
  accent: z.union([z.literal(''), z.string().regex(/^#[0-9a-fA-F]{6}$/)]),
  anonymous: z.boolean(),
  liveResults: z.boolean(),
});
export type Slide = z.infer<typeof slideSchema>;
export type Theme = (typeof themes)[number];
export const quizSchema = z.object({
  title: z.string().trim().min(1).max(100),
  theme: z.enum(themes),
  speedScoring: z.boolean(),
  draft: z.boolean(),
  slides: z.array(slideSchema).max(40),
  revision: z.number().int().nonnegative(),
}).refine((quiz) => new Set(quiz.slides.map((slide) => slide.id)).size === quiz.slides.length, 'Slide IDs must be unique.');
export type QuizInput = z.infer<typeof quizSchema>;
export type Quiz = QuizInput & { id: string };
export type QuizSummary = Omit<Quiz, 'slides'> & { count: number; updated: string };
export const codePattern = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;
export const joinSchema = z.object({
  code: z.string().trim().toUpperCase().regex(codePattern, 'Enter a six-character game code.'),
  nickname: z.string().trim().min(1).max(24).regex(/^[^\p{Cc}\p{Cf}]+$/u, 'Use a nickname without control characters.'),
});
export const responseSchema = z.object({
  questionId: z.uuid(),
  answer: z.union([z.string().trim().min(1).max(140), z.array(z.number().int().min(0).max(5)).min(1).max(6)]),
});
export type Answer = z.infer<typeof responseSchema>['answer'];
export const hostSchema = z.object({
  action: z.enum(['start', 'pause', 'resume', 'reveal', 'leaderboard', 'next', 'end', 'remove']),
  participantId: z.uuid().optional(),
  position: z.number().int().nonnegative(),
  phase: z.enum(['lobby', 'question', 'paused', 'reveal', 'leaderboard', 'finished']),
});
export type Phase = z.infer<typeof hostSchema>['phase'];
export type HostAction = z.infer<typeof hostSchema>;
export type PublicSlide = Omit<Slide, 'correct' | 'accepted' | 'explanation'> & {
  correct?: number[]; accepted?: string[]; explanation?: string;
};
export type Rank = { id: string; nickname: string; points: number; rank: number; change: number };
export type History = { id: string; title: string; theme: Theme; phase: Phase; created: string };
export type View = {
  id: string; title: string; theme: Theme; phase: Phase; position: number; total: number;
  code?: string; participants?: { id: string; nickname: string; online: boolean }[];
  connected: number; participantCount: number; responses: number; now: number;
  previewUntil?: number | null; advanceAt?: number | null; deadline: number | null; remaining: number | null; slide: PublicSlide | null;
  board: Rank[]; me?: Rank & { answered: boolean; answer?: Answer; earned?: number; correct?: boolean | null };
  tallies?: number[];
};
export type Report = {
  title: string; ended: string; board: Rank[];
  slides: { id: string; title: string; type: Slide['type']; choices: string[]; anonymous: boolean; tallies: number[] }[];
  responses: { participant: string; question: string; answer: Answer; points: number; correct: boolean | null }[];
};

export function freshSlide(type: Slide['type'] = 'choice'): Slide {
  return {
    id: globalThis.crypto.randomUUID(), type, title: '', description: '',
    choices: type === 'true-false' ? ['True', 'False'] : ['', '', '', ''],
    correct: [], accepted: [], seconds: 30, points: 1000, explanation: '',
    image: '', accent: '', anonymous: false, liveResults: false,
  };
}

export function quizProblem(slides: Slide[]) {
  if (!slides.length) return 'Add at least one slide.';
  for (const [index, slide] of slides.entries()) {
    const prefix = `Slide ${index + 1}`;
    if (!slide.title.trim()) return `${prefix} needs a title.`;
    if (slide.type === 'info') continue;
    if (slide.type === 'short') {
      if (!slide.accepted.some((answer) => answer.trim())) return `${prefix} needs an accepted answer.`;
      continue;
    }
    if (slide.choices.length < 2 || slide.choices.some((choice) => !choice.trim())) return `${prefix} needs at least two completed choices.`;
    if (slide.type === 'true-false' && (slide.choices.length !== 2 || slide.choices[0] !== 'True' || slide.choices[1] !== 'False')) {
      return `${prefix} needs True and False choices.`;
    }
    if (slide.type === 'poll') continue;
    if (!slide.correct.length || new Set(slide.correct).size !== slide.correct.length ||
        slide.correct.some((choice) => choice >= slide.choices.length) ||
        (slide.type !== 'multiple' && slide.correct.length !== 1)) return `${prefix} needs a valid answer key.`;
  }
  return '';
}
