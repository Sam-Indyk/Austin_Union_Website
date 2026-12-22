'use client';

// Tells the server which public page was viewed. Voting, account and admin
// pages are never reported.
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const COUNTED = /^\/($|events|mission|team|contact|donate)/;

/** Where the visitor came from: ?utm_source=…, else the other site's host name. */
function arrivalSource(): string {
  const utm = new URLSearchParams(location.search).get('utm_source');
  if (utm) return utm;
  try {
    const host = new URL(document.referrer).hostname.replace(/^www\./, '');
    return host === location.hostname.replace(/^www\./, '') ? 'internal' : host;
  } catch {
    return '';
  }
}

export function PageViews() {
  const path = usePathname();
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (last.current === path || !COUNTED.test(path)) return;
    const first = last.current === null;
    last.current = path;
    navigator.sendBeacon('/api/view', JSON.stringify({ path, source: first ? arrivalSource() : 'internal' }));
  }, [path]);
  return null;
}
