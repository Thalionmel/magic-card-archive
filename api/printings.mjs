// All paper printings of the card with this Scryfall id, newest first. Used to correct a wrongly scanned printing.
const json = (d, status = 200, age = 0) => Response.json(d, { status, headers: { 'Cache-Control': age ? `private, max-age=${age}` : 'private, no-store' } });
const ask = async u => {
  const r = await fetch(u, { headers: { Accept: 'application/json', 'User-Agent': 'MagicCardArchive/1.0 (private collection)' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('Scryfall answered ' + r.status);
  return r.json();
};
const R = { mythic: 'M', rare: 'R', uncommon: 'U', common: 'C', special: 'S', bonus: 'S' };

export async function GET(request) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return json({ error: 'bad id' }, 400);
  try {
    const c = await ask('https://api.scryfall.com/cards/' + id), o = c.oracle_id || c.card_faces?.[0]?.oracle_id;
    if (!o) return json({ cards: [], more: false });
    let u = 'https://api.scryfall.com/cards/search?' + new URLSearchParams({ q: `oracleid:${o} game:paper`, unique: 'prints', order: 'released', dir: 'desc', include_extras: 'true', include_variations: 'true' });
    const cards = [];
    for (let i = 0; u && i < 3; i++) {
      await new Promise(r => setTimeout(r, 120));
      const d = await ask(u);
      for (const x of d.data) cards.push({
        z: x.id, a: x.set, s: x.set_name, d: x.released_at, o: x.collector_number, r: /^Basic/.test(x.type_line) ? 'B' : R[x.rarity] || 'S', w: x.artist || '',
        n: x.finishes.includes('nonfoil'), f: x.finishes.some(k => k !== 'nonfoil'),
        p: [Number(x.prices?.eur) || 0, Number(x.prices?.eur_foil) || Number(x.prices?.eur_etched) || 0], b: x.border_color,
      });
      u = d.has_more ? d.next_page : null;
    }
    return json({ cards, more: !!u }, 200, 3600);
  } catch (e) { console.error(e); return json({ error: 'printings not available' }, 502); }
}
