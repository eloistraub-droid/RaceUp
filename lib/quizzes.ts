import type { PoolClient } from 'pg';
import { database, transaction } from './db';
import { Problem } from './http';
import { requireOwnedPdfPages } from './pdf-pages';
import { pdfPageId, quizProblem, type Quiz, type QuizInput, type QuizSummary } from './model';

const fields = 'id, title, theme, speed_scoring AS "speedScoring", draft, revision';

export async function quizList(owner: string) {
  const { rows } = await database().query<QuizSummary>(`
    SELECT ${fields}, updated_at AS updated,
      (SELECT count(*)::int FROM questions WHERE quiz_id = quizzes.id) AS count
    FROM quizzes WHERE owner_id = $1 ORDER BY updated_at DESC`, [owner]);
  return rows;
}

export async function readQuiz(owner: string, id: string, client: PoolClient | ReturnType<typeof database> = database()) {
  const { rows } = await client.query<Quiz>(`
    SELECT ${fields}, COALESCE((SELECT jsonb_agg(slide ORDER BY position)
      FROM questions WHERE quiz_id = quizzes.id), '[]'::jsonb) AS slides
    FROM quizzes WHERE owner_id = $1 AND id = $2`, [owner, id]);
  if (!rows[0]) throw new Problem(404, 'This quiz could not be found.');
  return rows[0];
}

export async function newQuiz(owner: string, title = 'Untitled quiz', source?: string) {
  return transaction(async (client) => {
    const original = source ? await readQuiz(owner, source, client) : null;
    const { rows } = await client.query<Quiz>(`
      INSERT INTO quizzes (owner_id, title, theme, speed_scoring) VALUES ($1, $2, $3, $4)
      RETURNING ${fields}`, [owner, original ? `${original.title.slice(0, 93)} (copy)` : title, original?.theme ?? 'orbit', original?.speedScoring ?? false]);
    const quiz = rows[0];
    if (source) {
      await client.query('INSERT INTO questions (quiz_id, id, position, slide) SELECT $1, id, position, slide FROM questions WHERE quiz_id = $2', [quiz.id, source]);
    }
    return { ...quiz, slides: original?.slides ?? [] };
  });
}

export async function saveQuiz(owner: string, id: string, quiz: QuizInput) {
  if (!quiz.draft) {
    const problem = quizProblem(quiz.slides);
    if (problem) throw new Problem(400, problem);
  }
  return transaction(async (client) => {
    const result = await client.query(`
      UPDATE quizzes SET title=$3, theme=$4, speed_scoring=$5, draft=$6, revision=revision + 1, updated_at=now()
      WHERE owner_id=$1 AND id=$2 AND revision=$7 RETURNING revision`,
    [owner, id, quiz.title, quiz.theme, quiz.speedScoring, quiz.draft, quiz.revision]);
    if (!result.rowCount) {
      await readQuiz(owner, id, client);
      throw new Problem(409, 'This quiz changed in another tab. Reopen it to load the saved version.');
    }
    const pdfPages = new Set(quiz.slides.map((slide) => pdfPageId(slide.image)).filter((id) => id !== null));
    await requireOwnedPdfPages(owner, [...pdfPages], client);
    await client.query('DELETE FROM questions WHERE quiz_id = $1', [id]);
    await client.query(`
      INSERT INTO questions (quiz_id, id, position, slide)
      SELECT $1, (slide->>'id')::uuid, (position - 1)::int, slide
      FROM jsonb_array_elements($2::jsonb) WITH ORDINALITY AS items(slide,position)`,
    [id, JSON.stringify(quiz.slides)]);
    return { revision: result.rows[0].revision as number };
  });
}

export async function deleteQuiz(owner: string, id: string) {
  const deleted = await database().query('DELETE FROM quizzes WHERE owner_id=$1 AND id=$2', [owner, id]);
  if (!deleted.rowCount) throw new Problem(404, 'This quiz could not be found.');
}
