import { ask, json } from '../lib/scryfall.mjs';

// All card names, for reading a card from a photo.
export async function GET() {
  try { return json({ names: (await ask('/catalog/card-names')).data }, 200, 7 * 86400); }
  catch (e) { console.error(e); return json({ error: 'names not available' }, 502); }
}
