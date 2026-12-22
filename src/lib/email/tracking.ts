// Open and click tracking for list emails.
//
// Each sent copy has its own token (email_sends.token). Opens are counted by a
// 1×1 image; clicks by sending links through /api/email/click. Click links are
// signed, so the address can't be used to redirect people to other sites.
import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = () => process.env.VOTE_SECRET ?? '';

export function signClick(token: string, url: string): string {
  return createHmac('sha256', secret()).update(`click:${token}:${url}`).digest('base64url').slice(0, 22);
}

export function verifyClick(token: string, url: string, sig: string): boolean {
  if (!secret()) return false;
  const a = Buffer.from(signClick(token, url));
  const b = Buffer.from(sig);
  return a.length === b.length && timingSafeEqual(a, b);
}

const unesc = (s: string) => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Adds the open pixel and routes links through the click counter. */
export function trackHtml(html: string, token: string, site: string): string {
  if (!secret()) return html;
  // Personal links (unsubscribe, cancel RSVP) contain private tokens: never logged.
  const isPrivate = (url: string) => url.startsWith(`${site}/unsubscribe`) || url.startsWith(`${site}/rsvp/`);
  const linked = html.replace(/<a href="(https?:\/\/[^"]+)"/g, (whole, raw: string) => {
    const url = unesc(raw);
    if (isPrivate(url)) return whole;
    const to = `${site}/api/email/click?t=${token}&u=${encodeURIComponent(url)}&s=${signClick(token, url)}`;
    return `<a href="${esc(to)}"`;
  });
  return linked.replace('</body>', `<img src="${site}/api/email/open?t=${token}" width="1" height="1" alt="" style="display:block;border:0;"></body>`);
}
