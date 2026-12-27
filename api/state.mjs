import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { readFileSync } from 'node:fs';

const FILE = 'state.json';
const COLS = ['edits', 'stars', 'decks', 'photos'];
const PATH = /^(edits|stars|decks|photos)\/[\w-]{1,64}$/;
const seed = JSON.parse(readFileSync(new URL('../seed.json', import.meta.url), 'utf8'));
const json = (d, status = 200) => Response.json(d, { status, headers: { 'Cache-Control': 'private, no-store' } });

async function read() {
  const r = await get(FILE, { access: 'private', useCache: false });
  if (!r) return { state: structuredClone(seed), times: {}, etag: null };
  const d = JSON.parse(await new Response(r.stream).text());
  return { state: d.state, times: d.times || {}, etag: r.blob.etag };
}

export async function GET() {
  const { state } = await read();
  return json({ state });
}

export async function POST(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ error: 'forbidden' }, 403);
  const text = await request.text();
  if (text.length > 1_000_000) return json({ error: 'too large' }, 413);
  let ops;
  try { ops = JSON.parse(text).ops; } catch { return json({ error: 'bad json' }, 400); }
  if (!Array.isArray(ops) || ops.length > 5000 || ops.some(o => !PATH.test(o?.path) || !(o.data === null || typeof o.data === 'object')))
    return json({ error: 'bad request' }, 400);
  for (let i = 0; i < 6; i++) {
    const { state, times, etag } = await read();
    for (const c of COLS) state[c] ??= {};
    let changed = false;
    for (const { path, data, t } of ops) {
      const time = Math.min(Number(t) || 0, Date.now() + 60000);
      if ((times[path] || 0) >= time) continue; // an older change never overwrites a newer one
      const [c, id] = path.split('/');
      if (data === null) delete state[c][id]; else state[c][id] = data;
      times[path] = time; changed = true;
    }
    if (!changed) return json({ ok: true });
    try {
      await put(FILE, JSON.stringify({ state, times }), {
        access: 'private', contentType: 'application/json', cacheControlMaxAge: 60,
        ...(etag ? { allowOverwrite: true, ifMatch: etag } : {}),
      });
      return json({ ok: true });
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) && etag) throw e;
      await new Promise(r => setTimeout(r, 120 * (i + 1)));
    }
  }
  return json({ error: 'busy' }, 409);
}
