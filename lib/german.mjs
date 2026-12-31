import { get, put } from '@vercel/blob';
import { ask, wait } from './scryfall.mjs';

// German card names with their English name, for reading German cards from a photo. Scryfall has no ready list, so its search is
// read page by page (about 150 pages, two a second at most) and kept in the store. A long run is split: what is read so far waits in PART.
const FILE = 'names-de.json', PART = 'names-de-part.json', OLD = 14 * 864e5;
const file = async n => { const r = await get(n, { access: 'private', useCache: false }); return r ? JSON.parse(await new Response(r.stream).text()) : null; };
const save = (n, d) => put(n, JSON.stringify(d), { access: 'private', contentType: 'application/json', allowOverwrite: true, cacheControlMaxAge: 60 });
const first = 'https://api.scryfall.com/cards/search?' + new URLSearchParams({ q: 'lang:de game:paper', unique: 'cards', order: 'name', include_multilingual: 'true' });

/* one card can give two names: "Vorderseite // Rückseite" */
export const pairs = x => {
  const f = x.card_faces?.some(c => c.printed_name) ? x.card_faces : [x];
  return f.map(c => c.printed_name).filter((n, i, a) => n && a.indexOf(n) === i).map(n => [n, x.name]);
};
export const german = () => file(FILE);
/* goes on for `ms`; returns the number of names once the list is complete, or how many are read so far as a negative number */
export async function build(ms, force) {
  const now = await file(FILE), end = Date.now() + ms;
  let p = await file(PART);
  if (!p?.next) { if (!force && now && Date.now() - now.at < OLD) return now.l.length; p = { next: first, l: [] }; }
  while (p.next && Date.now() < end) {
    const t = Date.now(), d = await ask(p.next, { data: [] });
    for (const x of d.data) if (x.layout !== 'art_series' && !/^(Token|Emblem)/.test(x.type_line || '')) p.l.push(...pairs(x));
    p.next = d.has_more ? d.next_page : null;
    if (p.next) await wait(Math.max(0, 600 - (Date.now() - t)));
  }
  if (p.next) { await save(PART, p); return -p.l.length; }
  /* never put a short list in place of a full one */
  if (p.l.length > (now?.l.length || 1000) * .9) await save(FILE, { at: Date.now(), l: p.l });
  await save(PART, {});
  return p.l.length;
}
