// A small card scan from Scryfall, for comparing a photo with it on the device (used only if the picture can't be read directly).
export async function GET(request) {
  const z = new URL(request.url).searchParams.get('id') || '';
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(z)) return new Response(null, { status: 400 });
  const r = await fetch(`https://cards.scryfall.io/small/front/${z[0]}/${z[1]}/${z}.jpg`, { signal: AbortSignal.timeout(10000) }).catch(() => null);
  if (!r?.ok) return new Response(null, { status: r?.status === 404 ? 404 : 502 });
  return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=2592000, immutable' } });
}
