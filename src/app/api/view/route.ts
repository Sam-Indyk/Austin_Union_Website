// Counts a page view (sent by <PageViews/>). Stores no cookie and no IP address:
// visitors are counted with a one-way hash that changes every day.
import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { hasDatabase, serviceClient } from '@/lib/supabase/clients';

const BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|monitor|facebookexternalhit|curl|wget|python/i;
const done = () => new NextResponse(null, { status: 204 });

export async function POST(request: NextRequest) {
  const secret = process.env.VOTE_SECRET;
  const ua = request.headers.get('user-agent') ?? '';
  if (!hasDatabase() || !secret || !ua || BOT.test(ua) || request.headers.get('sec-fetch-site') === 'cross-site') return done();

  const text = await request.text();
  if (text.length > 1000) return done();
  let body: { path?: unknown; source?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return done();
  }
  if (!body || typeof body.path !== 'string' || !/^\/[a-z0-9/-]{0,200}$/.test(body.path)) return done();
  const source = typeof body.source === 'string' && /^[a-z0-9._-]{1,100}$/i.test(body.source) ? body.source.toLowerCase() : '';

  const h = request.headers;
  const ip = h.get('x-nf-client-connection-ip') ?? h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? '';
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const visitor = createHash('sha256').update(`view:${secret}:${day}:${ip}:${ua}`).digest('hex').slice(0, 32);

  await serviceClient().rpc('record_page_view', {
    p_path: body.path,
    p_visitor: visitor,
    p_source: source,
    p_device: /mobi|android|iphone|ipad/i.test(ua) ? 'mobile' : 'desktop',
  });
  return done();
}
