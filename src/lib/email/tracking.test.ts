import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signClick, trackHtml, verifyClick } from './tracking.ts';

process.env.VOTE_SECRET = 'test-secret';
const SITE = 'https://austinunion.org';
const T = '11111111-1111-4111-8111-111111111111';

test('public links are tracked and signed; private links are untouched', () => {
  const html = `<body><a href="${SITE}/events/x?a=1&amp;b=2">e</a><a href="${SITE}/unsubscribe?t=abc">u</a><a href="${SITE}/rsvp/abc">c</a></body>`;
  const out = trackHtml(html, T, SITE);
  assert.ok(out.includes(`<a href="${SITE}/unsubscribe?t=abc"`));
  assert.ok(out.includes(`<a href="${SITE}/rsvp/abc"`));
  const link = new URL(out.match(/<a href="([^"]*api\/email\/click[^"]*)"/)![1].replace(/&amp;/g, '&'));
  assert.equal(link.searchParams.get('u'), `${SITE}/events/x?a=1&b=2`);
  assert.ok(verifyClick(T, link.searchParams.get('u')!, link.searchParams.get('s')!));
  assert.ok(out.includes(`/api/email/open?t=${T}`));
});

test('a changed destination is rejected', () => {
  assert.equal(verifyClick(T, 'https://evil.example', signClick(T, SITE)), false);
});
