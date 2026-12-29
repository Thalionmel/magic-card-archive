import { about, ask, json, print, wait } from '../lib/scryfall.mjs';

// Finds cards to add: by set code and number ("mh3 125"), by English name, then by the printed name in any language.
export async function GET(request) {
  const names = new URL(request.url).searchParams.getAll('name').filter(n => n && n.length < 160).slice(0, 8);
  if (names.length) {
    // exact names, read from a photo
    try {
      const d = await ask('/cards/collection', undefined, { identifiers: names.map(name => ({ name: name.split(' // ')[0] })) });
      const at = x => { const i = names.findIndex(n => n === x.name || n.split(' // ')[0] === x.name.split(' // ')[0]); return i < 0 ? 99 : i; };
      return json({ cards: d.data.filter(x => x.finishes).sort((a, b) => at(a) - at(b)).map(x => ({ z: x.id, k: about(x) })) }, 200, 3600);
    } catch (e) { console.error(e); return json({ error: 'search not available' }, 502); }
  }
  const q = (new URL(request.url).searchParams.get('q') || '').replace(/["\\():<>=]/g, ' ').trim().slice(0, 80), k = q.toLowerCase();
  if (k.length < 2) return json({ cards: [] });
  const find = async (s, o) => (await ask('/cards/search?' + new URLSearchParams({ q: s, order: 'edhrec', ...o }), { data: [] })).data.filter(x => x.finishes && x.layout !== 'art_series');
  const words = k.split(/\s+/).map(w => `name:"${w}"`).join(' ');
  try {
    const nr = k.match(/^([a-z0-9]{3,6})[\s#/-]+0*(\d{1,4}[a-z★]?)$/);
    if (nr) {
      const x = await ask(`/cards/${nr[1]}/${encodeURIComponent(nr[2])}`, null);
      if (x?.finishes && x.games?.includes('paper')) return json({ cards: [{ z: x.id, k: about(x), one: print(x) }] }, 200, 3600);
      await wait(120);
    }
    let a = await find(words + ' game:paper', { unique: 'cards', include_extras: 'true' });
    const said = new Map();
    if (!a.length) {
      await wait(120);
      const b = (await find(`lang:any ${words} game:paper`, { unique: 'prints', include_multilingual: 'true' })).filter(x => x.oracle_id), by = new Map();
      for (const x of b) if (!by.has(x.oracle_id)) { by.set(x.oracle_id, x); said.set(x.id, x.printed_name || x.card_faces?.[0]?.printed_name || ''); }
      a = [...by.values()];
    }
    const rank = x => { const n = (said.get(x.id) || x.name).toLowerCase(); return n === k ? 0 : n.startsWith(k) ? 1 : 2; };
    return json({ cards: a.map((x, i) => [rank(x), i, x]).sort((p, r) => p[0] - r[0] || p[1] - r[1]).slice(0, 15).map(([, , x]) => ({ z: x.id, k: about(x), ...(said.get(x.id) ? { said: said.get(x.id) } : {}) })) }, 200, 3600);
  } catch (e) { console.error(e); return json({ error: 'search not available' }, 502); }
}
