import { createHash, randomBytes } from 'node:crypto';
import type { PoolClient } from 'pg';
import { database, transaction } from './db';
import { Problem } from './http';
import type { Answer, History, HostAction, Phase, Rank, Report, Slide, Theme, View } from './model';
import { pdfPageReference, quizProblem } from './model';
import { readPdfPage } from './pdf-pages';
import { readQuiz } from './quizzes';
import { gameCode, grade, leaderboard, phaseAt, publicSlide } from './rules';

type Game = {
  id: string; code: string | null; title: string; theme: Theme; slides: Slide[]; position: number;
  owner_id: string; phase: Phase; speed_scoring: boolean; started_at: Date | null; deadline: Date | null;
  remaining_ms: number | null; elapsed_ms: number; ended_at: Date | null; advance_at: Date | null;
};
type Player = { id: string; nickname: string; last_seen_at: Date; removed_at: Date | null };
type StoredResponse = { participant_id: string; question_id: string; answer: Answer; correct: boolean | null; points: number };
export type Viewer = { owner: string } | { token: string };

const questionPreviewMs = 8_000;
const resultsDisplayMs = 5_000;
const presenceWindow = 28_000;
const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');
export const playerCookie = 'raceup_player';
export async function notify(client: PoolClient, id: string) {
  await client.query("SELECT pg_notify('raceup_updates',$1)", [id]);
}

export async function limit(scope: string, subject: string, max: number) {
  const key = tokenHash(`${scope}:${subject}`);
  const { rows } = await database().query<{ count: number }>(`
    INSERT INTO request_limits (key, window_start, count) VALUES ($1, now(), 1)
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN request_limits.window_start < now() - interval '1 minute' THEN 1 ELSE request_limits.count + 1 END,
      window_start = CASE WHEN request_limits.window_start < now() - interval '1 minute' THEN now() ELSE request_limits.window_start END
    RETURNING count`, [key]);
  if (Math.random() < 0.01) {
    await database().query("DELETE FROM request_limits WHERE window_start < now() - interval '1 day'");
  }
  if (rows[0].count > max) throw new Problem(429, 'Too many attempts. Wait a minute and try again.');
}

export async function createGame(owner: string, quizId: string) {
  await limit('host', owner, 12);
  return transaction(async (client) => {
    const quiz = await readQuiz(owner, quizId, client);
    const problem = quizProblem(quiz.slides);
    if (quiz.draft || problem) throw new Problem(400, problem || 'Publish the quiz before hosting.');
    for (let attempt = 0; attempt < 12; attempt++) {
      const { rows } = await client.query<{ id: string }>(`
        INSERT INTO game_sessions (owner_id, quiz_id, code, title, theme, speed_scoring, slides)
        VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (code) DO NOTHING RETURNING id`,
      [owner, quizId, gameCode(), quiz.title, quiz.theme, quiz.speedScoring, JSON.stringify(quiz.slides)]);
      if (rows[0]) return rows[0];
    }
    throw new Problem(503, 'A game code could not be reserved. Try again.');
  });
}

async function ownedGame(client: PoolClient, id: string, owner: string, lock = false) {
  const { rows } = await client.query<Game>(`SELECT * FROM game_sessions WHERE id=$1 AND owner_id=$2 ${lock ? 'FOR UPDATE' : ''}`, [id, owner]);
  if (!rows[0]) throw new Problem(404, 'This game could not be found.');
  return rows[0];
}

async function playerGame(client: PoolClient, id: string, token: string, lock = false) {
  const { rows } = await client.query<Game>(`
    SELECT game_sessions.* FROM game_sessions
    WHERE id=$1 AND EXISTS (SELECT 1 FROM participants WHERE game_id=$1 AND token_hash=$2 AND removed_at IS NULL)
    ${lock ? 'FOR UPDATE' : ''}`, [id, tokenHash(token)]);
  if (!rows[0]) throw new Problem(404, 'Your seat is no longer available. Return to the join screen.');
  return rows[0];
}

export async function joinGame(code: string, nickname: string) {
  return transaction(async (client) => {
    const { rows } = await client.query<Pick<Game, 'id' | 'phase'>>('SELECT id, phase FROM game_sessions WHERE code=$1 FOR UPDATE', [code]);
    const game = rows[0];
    if (!game) throw new Problem(404, 'This code is invalid or the game has finished.');
    if (game.phase !== 'lobby') throw new Problem(409, 'This game has already started.');
    const { rows: [capacity] } = await client.query<{ count: number }>(
      'SELECT count(*)::int AS count FROM participants WHERE game_id=$1 AND removed_at IS NULL', [game.id]);
    if (capacity.count >= 200) throw new Problem(409, 'This game is full.');
    const token = randomBytes(32).toString('base64url');
    const inserted = await client.query(`
      INSERT INTO participants (game_id,nickname,token_hash) VALUES ($1,$2,$3)
      ON CONFLICT (game_id,lower(nickname)) WHERE removed_at IS NULL DO NOTHING RETURNING id`,
    [game.id, nickname, tokenHash(token)]);
    if (!inserted.rowCount) throw new Problem(409, 'That nickname is already in use. Choose another.');
    await notify(client, game.id);
    return { id: game.id, token };
  });
}

async function moveGameTo(client: PoolClient, game: Game, position: number, now: number) {
  const slide = game.slides[position];
  if (!slide) {
    await client.query(`
      UPDATE game_sessions SET phase='finished', code=NULL, ended_at=now(),
        deadline=NULL, remaining_ms=NULL, advance_at=NULL WHERE id=$1`, [game.id]);
    return;
  }
  const info = slide.type === 'info';
  const opens = info ? now : now + questionPreviewMs;
  await client.query(`
    UPDATE game_sessions SET position=$2, phase=$3, started_at=$4,
      deadline=$5, remaining_ms=NULL, elapsed_ms=0, advance_at=NULL WHERE id=$1`,
  [game.id, position, info ? 'reveal' : 'question', new Date(opens), info ? null : new Date(opens + slide.seconds * 1000)]);
}

export async function control(owner: string, id: string, input: HostAction) {
  return transaction(async (client) => {
    const game = await ownedGame(client, id, owner, true);
    const now = Date.now();
    const phase = phaseAt(game.phase, game.deadline?.getTime() ?? null, now);
    if (game.phase === 'finished') throw new Problem(409, 'This game has finished.');
    const { action } = input;
    if (input.position !== game.position || (input.phase !== phase && action !== 'end')) {
      throw new Problem(409, 'The game moved on. Try again with the latest screen.');
    }
    if (action === 'remove' && phase === 'lobby' && input.participantId) {
      await client.query('UPDATE participants SET removed_at=now() WHERE game_id=$1 AND id=$2', [id, input.participantId]);
    } else if (action === 'end') {
      await moveGameTo(client, game, game.slides.length, now);
    } else if ((action === 'start' && phase === 'lobby') ||
              (action === 'next' && ['reveal', 'leaderboard'].includes(phase))) {
      await moveGameTo(client, game, action === 'start' ? 0 : game.position + 1, now);
    } else if (action === 'pause' && phase === 'question' && game.deadline && game.started_at && game.started_at.getTime() <= now) {
      await client.query("UPDATE game_sessions SET phase='paused', remaining_ms=$2, elapsed_ms=$3, deadline=NULL WHERE id=$1",
        [id, game.deadline.getTime() - now, game.elapsed_ms + now - game.started_at.getTime()]);
    } else if (action === 'resume' && phase === 'paused' && game.remaining_ms !== null) {
      await client.query("UPDATE game_sessions SET phase='question', started_at=$2, deadline=$3, remaining_ms=NULL WHERE id=$1",
        [id, new Date(now), new Date(now + game.remaining_ms)]);
    } else if (action === 'reveal' && ['question', 'paused'].includes(phase) && (game.started_at?.getTime() ?? now) <= now) {
      await client.query("UPDATE game_sessions SET phase='reveal', deadline=NULL, remaining_ms=NULL WHERE id=$1", [id]);
    } else if (action === 'leaderboard' && phase === 'reveal') {
      await client.query("UPDATE game_sessions SET phase='leaderboard', deadline=NULL, advance_at=NULL WHERE id=$1", [id]);
    } else {
      throw new Problem(409, 'That control is unavailable in this phase.');
    }
    await notify(client, id);
  });
}

export async function submit(id: string, token: string, questionId: string, answer: Answer) {
  return transaction(async (client) => {
    const game = await playerGame(client, id, token, true);
    const { rows: [player] } = await client.query<{ id: string }>(
      'SELECT id FROM participants WHERE game_id=$1 AND token_hash=$2 AND removed_at IS NULL', [id, tokenHash(token)]);
    if (!player) throw new Problem(404, 'Your seat is no longer available.');
    const now = Date.now();
    const slide = game.slides[game.position];
    if (phaseAt(game.phase, game.deadline?.getTime() ?? null, now) !== 'question' || slide.id !== questionId) {
      throw new Problem(409, 'This question is closed or paused.');
    }
    if (game.started_at && game.started_at.getTime() > now) throw new Problem(409, 'Read the question first. Answers will open shortly.');
    const elapsed = game.elapsed_ms + now - (game.started_at?.getTime() ?? now);
    const result = grade(slide, answer, elapsed, game.speed_scoring);
    if (!result) throw new Problem(400, 'Select an allowed answer.');
    const inserted = await client.query(`
      INSERT INTO responses (game_id,participant_id,question_id,answer,correct,points)
      VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING participant_id`,
    [id, player.id, slide.id, JSON.stringify(answer), result.correct, result.points]);
    if (!inserted.rowCount) throw new Problem(409, 'You already answered this question.');
    await client.query('UPDATE participants SET last_seen_at=now() WHERE game_id=$1 AND id=$2', [id, player.id]);
    const { rows: [{ complete }] } = await client.query<{ complete: boolean }>(`
      SELECT NOT EXISTS (
        SELECT 1 FROM participants AS p
        WHERE p.game_id=$1 AND p.removed_at IS NULL AND NOT EXISTS (
          SELECT 1 FROM responses AS r WHERE r.game_id=p.game_id AND r.participant_id=p.id AND r.question_id=$2
        )
      ) AS complete`, [id, slide.id]);
    if (complete) {
      await client.query(`
        UPDATE game_sessions SET phase='reveal', deadline=NULL, remaining_ms=NULL, advance_at=$2 WHERE id=$1`,
      [id, new Date(Date.now() + resultsDisplayMs)]);
    }
    await notify(client, id);
  });
}

export async function markPresent(id: string, token: string, force: boolean) {
  const { rows } = await database().query<{ returned: boolean }>(`
    WITH seat AS (
      SELECT id, last_seen_at FROM participants WHERE game_id=$1 AND token_hash=$2 AND removed_at IS NULL
    ), touched AS (
      UPDATE participants SET last_seen_at=now() FROM seat
      WHERE participants.id=seat.id AND ($3 OR seat.last_seen_at < now() - interval '8 seconds')
      RETURNING seat.last_seen_at < now() - interval '28 seconds' AS returned
    )
    SELECT returned FROM touched`, [id, tokenHash(token), force]);
  if (rows[0]?.returned) await database().query("SELECT pg_notify('raceup_updates',$1)", [id]);
}

async function gameData(client: PoolClient, id: string) {
  const { rows: players } = await client.query<Player>(`
    SELECT id, nickname, last_seen_at, removed_at FROM participants
    WHERE game_id=$1 AND removed_at IS NULL ORDER BY joined_at, id`, [id]);
  const { rows: answers } = await client.query<StoredResponse>(`
    SELECT participant_id, question_id, answer, correct, points FROM responses
    WHERE game_id=$1`, [id]);
  return { players, answers };
}

function ranks(players: Player[], answers: StoredResponse[], slide: Slide | null, include: boolean, finished = false): Rank[] {
  const totals = new Map<string, { points: number; previous: number }>();
  for (const answer of answers) {
    const current = slide?.id === answer.question_id;
    const total = totals.get(answer.participant_id) ?? { points: 0, previous: 0 };
    if (!current || include || finished) total.points += answer.points;
    if (!current) total.previous += answer.points;
    totals.set(answer.participant_id, total);
  }
  return leaderboard(players.map(({ id, nickname }) => ({ id, nickname, points: 0, previous: 0, ...totals.get(id) })));
}

function tally(slide: Slide, answers: StoredResponse[]) {
  const counts = slide.choices.map(() => 0);
  for (const { answer } of answers) {
    if (Array.isArray(answer)) for (const choice of answer) counts[choice]++;
  }
  return counts;
}

export async function gamePdfPage(id: string, pageId: string, viewer: Viewer) {
  return transaction(async (client) => {
    const game = 'owner' in viewer
      ? await ownedGame(client, id, viewer.owner)
      : await playerGame(client, id, viewer.token);
    if (['lobby', 'leaderboard', 'finished'].includes(game.phase) ||
        game.slides[game.position]?.image !== pdfPageReference(pageId)) {
      throw new Problem(404, 'This PDF page is unavailable.');
    }
    return readPdfPage(game.owner_id, pageId, client);
  });
}

async function readSnapshot(id: string, viewer: Viewer): Promise<View> {
  return transaction(async (client) => {
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const isHost = 'owner' in viewer;
    const game = isHost ? await ownedGame(client, id, viewer.owner) : await playerGame(client, id, viewer.token);
    const { players, answers } = await gameData(client, id);
    const now = Date.now();
    const deadline = game.deadline?.getTime() ?? null;
    const phase = phaseAt(game.phase, deadline, now);
    const slide = phase === 'lobby' ? null : game.slides[game.position];
    const starts = game.started_at?.getTime() ?? now;
    const previewUntil = phase === 'question' && starts > now ? starts : null;
    const closed = ['reveal', 'leaderboard', 'finished'].includes(phase);
    const current = answers.filter((answer) => answer.question_id === slide?.id);
    const board = ranks(players, answers, slide, closed, phase === 'finished');
    const participants = players.map(({ id, nickname, last_seen_at }) => ({
      id, nickname, online: now - last_seen_at.getTime() < presenceWindow,
    }));
    const result: View = {
      id, phase, title: game.title, theme: game.theme, position: game.position, total: game.slides.length,
      now, previewUntil, advanceAt: game.advance_at?.getTime() ?? null, deadline: phase === 'question' ? deadline : null, remaining: game.remaining_ms,
      connected: participants.filter((player) => player.online).length, participantCount: participants.length,
      responses: isHost || closed || (slide?.type === 'poll' && slide.liveResults) ? current.length : 0,
      slide: slide ? publicSlide(previewUntil ? { ...slide, choices: [] } : slide, closed) : null,
      board: isHost || phase === 'leaderboard' || phase === 'finished' ? board : [],
    };
    if (isHost) {
      result.code = game.code ?? undefined;
      result.participants = participants;
    } else {
      const { rows: [player] } = await client.query<{ id: string }>(
        'SELECT id FROM participants WHERE game_id=$1 AND token_hash=$2', [id, tokenHash(viewer.token)]);
      const rank = board.find((entry) => entry.id === player?.id);
      const own = current.find((answer) => answer.participant_id === player?.id);
      if (rank) result.me = { ...rank, answered: Boolean(own), answer: own?.answer, earned: closed ? own?.points : undefined, correct: closed ? own?.correct : undefined };
    }
    if (slide && (closed || (slide.type === 'poll' && (isHost || slide.liveResults)))) result.tallies = tally(slide, current);
    return result;
  });
}

export async function snapshot(id: string, viewer: Viewer): Promise<View> {
  const view = await readSnapshot(id, viewer);
  if (!view.advanceAt || view.advanceAt > Date.now()) return view;
  await transaction(async (client) => {
    const game = 'owner' in viewer
      ? await ownedGame(client, id, viewer.owner, true)
      : await playerGame(client, id, viewer.token, true);
    const now = Date.now();
    if (!game.advance_at || game.advance_at.getTime() > now) return;
    await moveGameTo(client, game, game.position + 1, now);
    await notify(client, id);
  });
  return readSnapshot(id, viewer);
}

export async function history(owner: string) {
  const { rows } = await database().query<History>(`
    SELECT id, title, theme, phase, created_at AS created FROM game_sessions
    WHERE owner_id=$1 ORDER BY created_at DESC LIMIT 100`, [owner]);
  return rows;
}

export async function report(owner: string, id: string): Promise<Report> {
  return transaction(async (client) => {
    const game = await ownedGame(client, id, owner);
    if (!game.ended_at) throw new Problem(409, 'End the competition to see its saved report.');
    const { players, answers } = await gameData(client, id);
    const anonymous = new Set(game.slides.filter((slide) => slide.type === 'poll' && slide.anonymous).map((slide) => slide.id));
    return {
      title: game.title, ended: game.ended_at.toISOString(),
      board: ranks(players, answers, game.slides[game.position], true, true),
      slides: game.slides.map((slide) => ({
        id: slide.id, title: slide.title, type: slide.type, choices: slide.choices,
        anonymous: slide.type === 'poll' && slide.anonymous,
        tallies: tally(slide, answers.filter((answer) => answer.question_id === slide.id)),
      })),
      responses: answers.filter((answer) => !anonymous.has(answer.question_id)).map((answer) => ({
        participant: answer.participant_id, question: answer.question_id,
        points: answer.points, correct: answer.correct, answer: answer.answer,
      })),
    };
  });
}
