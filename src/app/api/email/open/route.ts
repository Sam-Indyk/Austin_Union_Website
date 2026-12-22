// The 1×1 image in list emails: counts an open.
import { NextResponse, type NextRequest } from 'next/server';
import { hasDatabase, serviceClient } from '@/lib/supabase/clients';

const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64');

export async function GET(request: NextRequest) {
  const t = request.nextUrl.searchParams.get('t') ?? '';
  if (hasDatabase() && /^[0-9a-f-]{36}$/i.test(t)) await serviceClient().rpc('record_email_open', { p_token: t });
  return new NextResponse(GIF, { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'private, no-store' } });
}
