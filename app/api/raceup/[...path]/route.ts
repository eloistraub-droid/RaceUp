import { z } from 'zod';
import { database } from '../../../../lib/db';
import { NextRequest } from 'next/server';
import { failed, payload, Problem, response, sameOrigin, teacher, uuid } from '../../../../lib/http';
import { control, createGame, gamePdfPage, history, joinGame, limit, playerCookie, report, snapshot, submit } from '../../../../lib/games';
import { liveResponse } from '../../../../lib/live';
import { hostSchema, joinSchema, quizSchema, responseSchema } from '../../../../lib/model';
import { readPdfPage, savePdfPage } from '../../../../lib/pdf-pages';
import { deleteQuiz, newQuiz, quizList, readQuiz, saveQuiz } from '../../../../lib/quizzes';

export const runtime = 'nodejs';
export const maxDuration = 60;
type Context = { params: Promise<{ path: string[] }> };
const quizName = z.object({ title: z.string().trim().min(1).max(100).optional() });

function visitor(request: Request) {
  return request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
}
async function handle(request: NextRequest, context: Context) {
  const { path } = await context.params;
  const [area, rawId, operation] = path;
  const method = request.method;
  if (method !== 'GET') sameOrigin(request);
  if (path.length === 1 && area === 'health' && method === 'GET') {
    await database().query('SELECT 1 FROM game_sessions LIMIT 1');
    return response({ status: 'ok' });
  }
  if (path.length === 1 && area === 'join' && method === 'POST') {
    await limit('join', visitor(request), 120);
    const { code, nickname } = await payload(request, joinSchema);
    const { id, token } = await joinGame(code, nickname);
    const secure = process.env.BETTER_AUTH_URL?.startsWith('https:') ? '; Secure' : '';
    return response({ id }, 201, {
      'Set-Cookie': `${playerCookie}=${token}; Path=/api/raceup/play/${id}; HttpOnly; SameSite=Lax; Max-Age=86400${secure}`,
    });
  }
  if (area === 'pdf-pages' && path.length <= 2) {
    const owner = await teacher(request);
    if (path.length === 1 && method === 'POST') {
      await limit('pdf-page', owner, 20);
      return response(await savePdfPage(owner, request), 201);
    }
    if (path.length === 2 && method === 'GET') return readPdfPage(owner, uuid(rawId));
  }
  if (area === 'play' && path.length >= 2 && path.length <= 4) {
    const token = request.cookies.get(playerCookie)?.value;
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new Problem(401, 'Join the game to reserve a seat.');
    const id = uuid(rawId);
    if (path.length === 4 && operation === 'pdf-pages' && method === 'GET') return gamePdfPage(id, uuid(path[3]), { token });
    if (path.length === 4) throw new Problem(404, 'This page could not be found.');
    if (path.length === 2 && method === 'GET') return response(await snapshot(id, { token }));
    if (operation === 'events' && method === 'GET') return liveResponse(request, id, { token });
    if (operation === 'answer' && method === 'POST') {
      await limit('answer', token, 90);
      const { questionId, answer } = await payload(request, responseSchema);
      await submit(id, token, questionId, answer);
      return response({ saved: true });
    }
  }
  if (area === 'quizzes' && path.length <= 3) {
    const owner = await teacher(request);
    if (path.length === 1) {
      if (method === 'GET') return response(await quizList(owner));
      if (method === 'POST') {
        await limit('quiz', owner, 40);
        const { title } = await payload(request, quizName);
        return response(await newQuiz(owner, title), 201);
      }
    } else {
      const id = uuid(rawId);
      if (path.length === 2 && method === 'GET') return response(await readQuiz(owner, id));
      if (path.length === 2 && method === 'PUT') return response(await saveQuiz(owner, id, await payload(request, quizSchema)));
      if (path.length === 2 && method === 'DELETE') { await deleteQuiz(owner, id); return response({ deleted: true }); }
      if (operation === 'duplicate' && method === 'POST') {
        await limit('quiz', owner, 40);
        return response(await newQuiz(owner, undefined, id), 201);
      }
      if (operation === 'host' && method === 'POST') return response(await createGame(owner, id), 201);
    }
  }
  if (area === 'host' && path.length <= 4) {
    const owner = await teacher(request);
    if (path.length === 1 && method === 'GET') return response(await history(owner));
    if (path.length >= 2) {
      const id = uuid(rawId);
      if (path.length === 4 && operation === 'pdf-pages' && method === 'GET') return gamePdfPage(id, uuid(path[3]), { owner });
      if (path.length === 4) throw new Problem(404, 'This page could not be found.');
      if (path.length === 2 && method === 'GET') return response(await snapshot(id, { owner }));
      if (operation === 'events' && method === 'GET') return liveResponse(request, id, { owner });
      if (operation === 'report' && method === 'GET') return response(await report(owner, id));
      if (operation === 'control' && method === 'POST') {
        await limit('control', owner, 150);
        await control(owner, id, await payload(request, hostSchema));
        return response(await snapshot(id, { owner }));
      }
    }
  }
  throw new Problem(404, 'This page could not be found.');
}
const route = async (request: NextRequest, context: Context) => {
  try { return await handle(request, context); }
  catch (error) { return failed(error); }
};
export { route as GET, route as POST, route as PUT, route as DELETE };
