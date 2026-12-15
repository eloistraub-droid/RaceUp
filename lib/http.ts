import { z } from 'zod';
import { auth } from './auth';

export class Problem extends Error {
  constructor(public readonly status: number, message: string) { super(message); }
}
export async function teacher(request: Request) {
  const session = await auth().api.getSession({ headers: request.headers });
  if (!session) throw new Problem(401, 'Sign in as a teacher to continue.');
  return session.user.id;
}
export function uuid(value: string) {
  if (!z.uuid().safeParse(value).success) throw new Problem(404, 'This page could not be found.');
  return value;
}
export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const base = process.env.BETTER_AUTH_URL;
  if (!origin || !base || origin !== new URL(base).origin) throw new Problem(403, 'The request must come from RaceUp.');
}
export async function readBody(request: Request, maxBytes: number) {
  if (!request.body) throw new Problem(400, 'A request body is required.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new Problem(413, 'This request is too large.');
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks, total);
  } finally { reader.releaseLock(); }
}

export async function payload<T>(request: Request, schema: z.ZodType<T>) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) throw new Problem(415, 'Send JSON.');
  const text = new TextDecoder().decode(await readBody(request, 350_000));
  let decoded: unknown;
  try { decoded = JSON.parse(text); } catch { throw new Problem(400, 'Send valid JSON.'); }
  const result = schema.safeParse(decoded);
  if (!result.success) throw new Problem(400, result.error.issues[0]?.message ?? 'Check your inputs.');
  return result.data;
}
export function response(body: unknown, status = 200, headers?: Record<string, string>) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'private, no-store', ...headers } });
}
export function failed(error: unknown) {
  if (error instanceof Problem) return response({ message: error.message }, error.status);
  console.error('RaceUp request failed', error instanceof Error ? error.name : typeof error);
  return response({ message: 'RaceUp could not finish that request. Please try again.' }, 500);
}
