import { EventEmitter } from 'node:events';
import { Client } from 'pg';
import { markPresent, snapshot, type Viewer } from './games';
import { Problem } from './http';

const updates = new EventEmitter();
updates.setMaxListeners(0);
let listener: Client | undefined;
let opening = false;

async function listen() {
  if (listener || opening) return;
  opening = true;
  const client = new Client({
    connectionString: process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL,
    connectionTimeoutMillis: 4000,
  });
  const disconnected = () => {
    if (listener === client) listener = undefined;
  };
  client.on('error', disconnected);
  client.on('end', disconnected);
  client.on('notification', (event) => {
    if (event.channel === 'raceup_updates' && event.payload) updates.emit(event.payload);
  });
  try {
    await client.connect();
    await client.query('LISTEN raceup_updates');
    listener = client;
  } catch {
    await client.end().catch(() => undefined);
  } finally {
    opening = false;
  }
}

export function liveResponse(request: Request, id: string, viewer: Viewer) {
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let stopped = false;
      let refreshing = false;
      let dirty = false;
      let last = '';
      let expiry: ReturnType<typeof setTimeout> | undefined;
      const send = (message: string) => {
        if (!stopped) controller.enqueue(encoder.encode(message));
      };
      function stop(close = true) {
        if (stopped) return;
        stopped = true;
        clearInterval(pulse);
        clearTimeout(expiry);
        clearTimeout(recycle);
        updates.off(id, refresh);
        request.signal.removeEventListener('abort', abort);
        if (close) controller.close();
      }
      const abort = () => stop();
      cleanup = () => stop(false);
      async function refresh() {
        if (stopped) return;
        if (refreshing) { dirty = true; return; }
        refreshing = true;
        try {
          const view = await snapshot(id, viewer);
          const signature = JSON.stringify({ ...view, now: 0 });
          if (signature !== last) {
            last = signature;
            send(`data: ${JSON.stringify(view)}\n\n`);
          }
          if (!stopped) {
            clearTimeout(expiry);
            const updateAt = view.previewUntil ?? view.deadline ?? view.advanceAt;
            if (updateAt) expiry = setTimeout(refresh, Math.max(30, updateAt - Date.now() + 15));
          }
        } catch (error) {
          if (error instanceof Problem) {
            send(`event: unavailable\ndata: ${JSON.stringify(error.message)}\n\n`);
            stop();
          }
        } finally {
          refreshing = false;
          if (dirty) { dirty = false; void refresh(); }
        }
      }
      function heartbeat(force: boolean) {
        void listen();
        if ('token' in viewer) void markPresent(id, viewer.token, force).catch(() => undefined);
        void refresh();
      }
      const pulse = setInterval(() => { send(': heartbeat\n\n'); heartbeat(false); }, 5_000);
      const recycle = setTimeout(abort, 55_000);
      request.signal.addEventListener('abort', abort);
      if (request.signal.aborted) { stop(); return; }
      updates.on(id, refresh);
      send('retry: 700\n\n');
      heartbeat(true);
    },
    cancel() { cleanup(); },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
