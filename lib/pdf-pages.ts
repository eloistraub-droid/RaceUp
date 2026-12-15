import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { database } from './db';
import { Problem, readBody } from './http';
import { pdfPageMaxBytes, pdfPageReference } from './model';

export async function savePdfPage(owner: string, request: Request) {
  if (request.headers.get('content-type') !== 'image/jpeg') {
    throw new Problem(415, 'Upload a rendered PDF page.');
  }
  const jpeg = await readBody(request, pdfPageMaxBytes);
  if (jpeg.length < 6 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8 || jpeg[2] !== 0xff ||
      jpeg.at(-2) !== 0xff || jpeg.at(-1) !== 0xd9) {
    throw new Problem(400, 'The PDF page could not be read as an image.');
  }
  const digest = createHash('sha256').update(jpeg).digest('hex');
  const { rows: [page] } = await database().query<{ id: string }>(`
    INSERT INTO pdf_slide_pages (owner_id, digest, jpeg) VALUES ($1, $2, $3)
    ON CONFLICT (owner_id, digest) DO UPDATE SET digest = EXCLUDED.digest
    RETURNING id`, [owner, digest, jpeg]);
  return { image: pdfPageReference(page.id) };
}

export async function requireOwnedPdfPages(owner: string, ids: string[], client: PoolClient) {
  if (!ids.length) return;
  const { rowCount } = await client.query(
    'SELECT id FROM pdf_slide_pages WHERE owner_id = $1 AND id = ANY($2::uuid[])', [owner, ids]);
  if (rowCount !== ids.length) throw new Problem(400, 'A PDF page is unavailable. Choose the page again.');
}

export async function readPdfPage(owner: string, id: string, client: PoolClient | ReturnType<typeof database> = database()) {
  const { rows: [page] } = await client.query<{ jpeg: Buffer }>(
    'SELECT jpeg FROM pdf_slide_pages WHERE id = $1 AND owner_id = $2', [id, owner]);
  if (!page) throw new Problem(404, 'This PDF page is unavailable.');
  return new Response(new Uint8Array(page.jpeg), {
    headers: {
      'Content-Type': 'image/jpeg',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
