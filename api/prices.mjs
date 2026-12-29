import { get, put } from '@vercel/blob';
import { readFileSync } from 'node:fs';

// Prices in euro (Cardmarket, through Scryfall). Scryfall updates them once a day, so they are fetched at most once a day.
const FILE = 'prices.json';
const DAY = 20 * 3600e3;
const ids = [...new Set(JSON.parse(readFileSync(new URL('../public/copies.json', import.meta.url), 'utf8')).map(c => c.z).filter(Boolean))];
const json = (d, status = 200) => Response.json(d, { status, headers: { 'Cache-Control': 'private, no-store' } });
const wait = ms => new Promise(r => setTimeout(r, ms));
let running = null;

async function read() {
  const r = await get(FILE, { access: 'private', useCache: false });
  return r ? JSON.parse(await new Response(r.stream).text()) : { at: 0, p: {} };
}

async function batch(part) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'User-Agent': 'MagicCardArchive/1.0 (private collection)' },
      body: JSON.stringify({ identifiers: part.map(id => ({ id })) }),
      signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (r?.ok) return (await r.json()).data;
    console.warn('price request failed', r?.status ?? 'no answer', 'try', i + 1);
    if (r && r.status !== 429 && r.status < 500) return null;
    await wait(r?.status === 429 ? 30000 : 3000);
  }
  return null;
}

async function update(old) {
  const p = { ...old.p };
  let bad = 0, n = 0;
  for (let i = 0; i < ids.length; i += 75) {
    if (i) await wait(600);
    const cards = await batch(ids.slice(i, i + 75));
    if (!cards) { if (++bad > 3) throw new Error('Scryfall did not answer'); continue; }
    for (const c of cards) {
      const e = Number(c.prices?.eur) || 0, f = Number(c.prices?.eur_foil) || 0;
      if (e || f) p[c.id] = f ? [e, f] : [e]; else delete p[c.id];
      n++;
    }
  }
  const d = { at: Date.now(), p };
  await put(FILE, JSON.stringify(d), { access: 'private', contentType: 'application/json', allowOverwrite: true, cacheControlMaxAge: 60 });
  console.log(`prices updated: ${n} of ${ids.length} cards found, ${Object.keys(p).length} with a price, ${bad} requests failed`);
  return d;
}

export async function GET() { return json(await read()); }

export async function POST(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ error: 'forbidden' }, 403);
  const old = await read();
  if (Date.now() - old.at < DAY) return json(old);
  try { running ??= update(old); return json(await running); }
  catch (e) { console.error(e); return json({ error: 'prices not available' }, 502); }
  finally { running = null; }
}
