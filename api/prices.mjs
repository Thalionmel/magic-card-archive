import { get, put } from '@vercel/blob';
import { readFileSync } from 'node:fs';
import { build } from '../lib/german.mjs';

// Prices in euro (Cardmarket, through Scryfall). Scryfall updates them once a day, so they are fetched about once a day:
// by the daily schedule in vercel.json, or when the archive is opened and the stored prices are a day old.
const FILE = 'prices.json', HIST = 'history.json';
const PAUSE = 12 * 3600e3;
const own = [...new Set(JSON.parse(readFileSync(new URL('../public/copies.json', import.meta.url), 'utf8')).map(c => c.z).filter(Boolean))];
const json = (d, status = 200) => Response.json(d, { status, headers: { 'Cache-Control': 'private, no-store' } });
const wait = ms => new Promise(r => setTimeout(r, ms));
const day = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
let running = null;

async function file(name, none) {
  const r = await get(name, { access: 'private', useCache: false });
  return r ? JSON.parse(await new Response(r.stream).text()) : none;
}
const read = () => file(FILE, { at: 0, p: {} });
const save = (name, d) => put(name, JSON.stringify(d), { access: 'private', contentType: 'application/json', allowOverwrite: true, cacheControlMaxAge: 60 });

/* History: {ids:[…], days:[{d:'2026-12-29', e:[cents…], f:[foil cents…]}]}. A card keeps its place in ids for good; 0 means no price. */
export function addDay(h, d, p) {
  const at = new Map(h.ids.map((id, i) => [id, i]));
  for (const id in p) if (!at.has(id)) { at.set(id, h.ids.length); h.ids.push(id); }
  const row = k => h.ids.map(id => Math.round((p[id]?.[k] || 0) * 100));
  h.days = [...h.days.filter(x => x.d !== d), { d, e: row(0), f: row(1) }].sort((a, b) => (a.d < b.d ? -1 : 1));
  return h;
}
/* Every day for a month, then one a week for a year, then one a month, so the file stays small. The first day always stays. */
export function thin(h) {
  const last = Date.parse(h.days.at(-1).d), seen = new Set();
  h.days = h.days.filter(({ d }, i) => {
    const age = (last - Date.parse(d)) / 864e5;
    if (!i || age <= 31) return true;
    const k = age <= 366 ? 'w' + Math.floor((Date.parse(d) / 864e5 + 3) / 7) : 'm' + d.slice(0, 7);
    return !seen.has(k) && seen.add(k);
  });
  return h;
}
async function history(old) {
  const h = await file(HIST, null);
  if (h) return h;
  return old.at ? addDay({ ids: [], days: [] }, day(old.at), old.p) : { ids: [], days: [] };
}

/* the printings in the archive, and the ones chosen in the check list or added on the site */
async function wanted() {
  const s = await file('state.json', null);
  return [...new Set([...own, ...[...Object.values(s?.state?.edits || {}).map(e => e?.v?.z), ...Object.values(s?.state?.cards || {}).map(e => e?.z)].filter(z => /^[0-9a-f-]{36}$/.test(z))])];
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
  const h = await history(old), ids = await wanted(), p = { ...old.p };
  let bad = 0, n = 0;
  for (let i = 0; i < ids.length; i += 75) {
    if (i) await wait(600);
    const cards = await batch(ids.slice(i, i + 75));
    if (!cards) { if (++bad > 3) throw new Error('Scryfall did not answer'); continue; }
    for (const c of cards) {
      const e = Number(c.prices?.eur) || 0, f = Number(c.prices?.eur_foil) || Number(c.prices?.eur_etched) || 0;
      if (e || f) p[c.id] = f ? [e, f] : [e]; else delete p[c.id];
      n++;
    }
  }
  const d = { at: Date.now(), p };
  await save(HIST, thin(addDay(h, day(d.at), p)));
  await save(FILE, d);
  console.log(`prices updated: ${n} of ${ids.length} cards found, ${Object.keys(p).length} with a price, ${bad} requests failed, ${h.days.length} days saved`);
  return d;
}
async function refresh() {
  const old = await read();
  if (Date.now() - old.at < PAUSE) return old;
  try { running ??= update(old); return await running; } finally { running = null; }
}

export async function GET(request) {
  const q = new URL(request.url).searchParams;
  if (q.has('history')) return json(await history(await read()));
  if (q.has('daily')) {
    try { const { at } = await refresh(); console.log('daily price run, prices from', new Date(at).toISOString());
      await build(100000).then(n => console.log('german names', n)).catch(e => console.error('german names', e));
      return json({ at }); }
    catch (e) { console.error(e); return json({ error: 'prices not available' }, 502); }
  }
  return json(await read());
}

export async function POST(request) {
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin') return json({ error: 'forbidden' }, 403);
  try { return json(await refresh()); }
  catch (e) { console.error(e); return json({ error: 'prices not available' }, 502); }
}
