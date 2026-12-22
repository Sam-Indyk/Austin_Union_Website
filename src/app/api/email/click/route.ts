// Links in list emails pass through here: counts the click, then continues to
// the page. Only links this site signed are followed.
import { NextResponse, type NextRequest } from 'next/server';
import { verifyClick } from '@/lib/email/tracking';
import { hasDatabase, serviceClient } from '@/lib/supabase/clients';

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams;
  const [t, u, s] = [q.get('t') ?? '', q.get('u') ?? '', q.get('s') ?? ''];
  if (!/^[0-9a-f-]{36}$/i.test(t) || !verifyClick(t, u, s)) return NextResponse.redirect(new URL('/', process.env.NEXT_PUBLIC_SITE_URL ?? request.url));
  if (hasDatabase()) await serviceClient().rpc('record_email_click', { p_token: t, p_url: u });
  return NextResponse.redirect(u, { headers: { 'Cache-Control': 'private, no-store' } });
}
