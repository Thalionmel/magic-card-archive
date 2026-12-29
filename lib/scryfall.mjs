// What the archive needs from Scryfall's card data.
export const ask = async (path, none, body) => {
  const r = await fetch(path.startsWith('http') ? path : 'https://api.scryfall.com' + path, {
    ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
    headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), 'User-Agent': 'MagicCardArchive/1.0 (private collection)' }, signal: AbortSignal.timeout(15000),
  });
  if (r.status === 404 && none !== undefined) return none;
  if (!r.ok) throw new Error('Scryfall answered ' + r.status);
  return r.json();
};
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const json = (d, status = 200, age = 0) => Response.json(d, { status, headers: { 'Cache-Control': age ? `private, max-age=${age}` : 'private, no-store' } });
const R = { mythic: 'M', rare: 'R', uncommon: 'U', common: 'C' };
const F = { modern: 'm', pauper: 'p', legacy: 'l', vintage: 'v', pioneer: 'i', standard: 's', commander: 'c' };

/* one printing */
export const print = x => ({
  z: x.id, a: x.set, s: x.set_name, d: x.released_at, o: x.collector_number, r: /^Basic/.test(x.type_line) ? 'B' : R[x.rarity] || 'S', w: x.artist || '',
  n: x.finishes.includes('nonfoil'), f: x.finishes.some(k => k !== 'nonfoil'),
  p: [Number(x.prices?.eur) || 0, Number(x.prices?.eur_foil) || Number(x.prices?.eur_etched) || 0], b: x.border_color,
});
/* the card itself, in the same form as public/names.json */
export const about = x => {
  const f = x.card_faces?.length ? x.card_faces : [x], t = x.type_line || f.map(c => c.type_line).join(' // '), token = /^Token/.test(t);
  const cs = x.colors || f.flatMap(c => c.colors || []), m = x.mana_cost ?? f.map(c => c.mana_cost).filter(Boolean).join(' // '), a = f[0];
  return {
    n: x.name + (token && !/ Token$/.test(x.name) ? ' Token' : ''), m, v: Math.floor(x.cmc || 0), t, x: f.map(c => c.oracle_text || '').join('\n<>\n').replace(/^\n<>\n$/, '').slice(0, 3000),
    c: [...'WUBRG'].filter(k => cs.includes(k)).join('') || (/Land/.test(t.split(' // ')[0]) ? 'L' : 'C'),
    p: a.power != null ? `${a.power}/${a.toughness}` : a.loyalty ? 'Loyalty ' + a.loyalty : '', r: x.reserved ? 1 : 0,
    g: Object.keys(F).filter(k => ['legal', 'restricted'].includes(x.legalities?.[k])).map(k => F[k]).join(''),
    ...(x.legalities?.vintage === 'restricted' ? { z: 1 } : {}),
  };
};
