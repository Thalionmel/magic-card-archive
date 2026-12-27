import { get, put, del } from '@vercel/blob';
import { randomBytes } from 'node:crypto';

const idOf = r => { const id = new URL(r.url).searchParams.get('id') || ''; return /^[a-f0-9]{32}$/.test(id) ? id : null; };
const own = r => { const s = r.headers.get('sec-fetch-site'); return !s || s === 'same-origin'; };

export async function GET(request) {
  const id = idOf(request);
  const r = id && await get(`photos/${id}.jpg`, { access: 'private' });
  if (!r) return new Response('Not found', { status: 404 });
  return new Response(r.stream, { headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'private, max-age=31536000, immutable' } });
}
export async function POST(request) {
  if (!own(request)) return new Response('Forbidden', { status: 403 });
  const b = Buffer.from(await request.arrayBuffer());
  if (b.length > 3_000_000 || b[0] !== 0xff || b[1] !== 0xd8) return new Response('Not a JPEG', { status: 415 });
  const id = randomBytes(16).toString('hex');
  await put(`photos/${id}.jpg`, b, { access: 'private', contentType: 'image/jpeg' });
  return Response.json({ id });
}
export async function DELETE(request) {
  const id = idOf(request);
  if (!own(request) || !id) return new Response('Bad request', { status: 400 });
  await del(`photos/${id}.jpg`);
  return Response.json({ ok: true });
}
