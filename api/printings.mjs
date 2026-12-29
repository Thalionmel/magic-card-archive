import { ask, json, print, wait } from '../lib/scryfall.mjs';

// All paper printings of the card with this Scryfall id, newest first.
export async function GET(request) {
  const id = new URL(request.url).searchParams.get('id') || '';
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) return json({ error: 'bad id' }, 400);
  try {
    const c = await ask('/cards/' + id), o = c.oracle_id || c.card_faces?.[0]?.oracle_id;
    if (!o) return json({ cards: [], more: false });
    let u = '/cards/search?' + new URLSearchParams({ q: `oracleid:${o} game:paper`, unique: 'prints', order: 'released', dir: 'desc', include_extras: 'true', include_variations: 'true' });
    const cards = [];
    for (let i = 0; u && i < 3; i++) {
      await wait(120);
      const d = await ask(u);
      cards.push(...d.data.map(print));
      u = d.has_more ? d.next_page : null;
    }
    return json({ cards, more: !!u }, 200, 3600);
  } catch (e) { console.error(e); return json({ error: 'printings not available' }, 502); }
}
