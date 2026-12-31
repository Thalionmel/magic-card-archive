import { ask, json } from '../lib/scryfall.mjs';
import { build, german } from '../lib/german.mjs';

// All card names, for reading a card from a photo. ?lang=de: German names, each with the English one. ?lang=de&build=1 reads on for the German list.
export async function GET(request) {
  const u = new URL(request.url).searchParams;
  try {
    if (u.get('lang') === 'de') {
      if (u.get('build')) { const n = await build(40000); return json({ complete: n > 0, names: Math.abs(n) }); }
      const d = await german();
      return json({ names: d?.l || [] }, 200, d ? 86400 : 0);
    }
    return json({ names: (await ask('/catalog/card-names')).data }, 200, 7 * 86400);
  } catch (e) { console.error(e); return json({ error: 'names not available' }, 502); }
}
