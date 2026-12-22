import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { requireStaff } from '@/lib/auth/viewer';
import { formatShortDay } from '@/lib/dates';
import { check, serviceClient } from '@/lib/supabase/clients';

export const metadata: Metadata = { title: 'Stats' };

/** What public.site_stats() returns. */
interface Stats {
  views: number;
  visitors: number;
  prev_views: number;
  mobile_views: number;
  new_subscribers: number;
  unsubscribes: number;
  rsvps: number;
  days: { day: string; views: number; visitors: number }[];
  pages: { path: string; views: number; visitors: number }[];
  sources: { source: string; views: number }[];
  emails: { id: string; kind: string; subject: string; event_id: string | null; sent_at: string; sent: number; opened: number; clicked: number; failed: number }[];
  events: { id: string; title: string; starts_at: string; views: number; going: number; waitlist: number; cancelled: number; attended: number }[];
}

const RANGES = [7, 30, 90, 365];
const n = (x: number) => x.toLocaleString('en-US');
const pct = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : '–');
const dayLabel = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

function DailyChart({ days }: { days: Stats['days'] }) {
  const W = 900;
  const H = 180;
  const max = Math.max(1, ...days.map((d) => d.views));
  const step = W / days.length;
  const bar = Math.max(1, step * (days.length > 100 ? 1 : 0.76));
  const total = days.reduce((a, d) => a + d.views, 0);
  return (
    <figure className="stats-chart">
      <p className="muted small">Busiest day: {n(max === 1 && total === 0 ? 0 : max)} views</p>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Views per day, ${total} in total`}>
        {days.map((d, i) => {
          const h = (d.views / max) * (H - 4);
          return (
            <rect key={d.day} x={i * step + (step - bar) / 2} y={H - h} width={bar} height={h}>
              <title>{`${dayLabel(d.day)}: ${d.views} views, ${d.visitors} visitors`}</title>
            </rect>
          );
        })}
      </svg>
      <figcaption className="muted small">
        <span>{dayLabel(days[0].day)}</span>
        <span>{dayLabel(days[days.length - 1].day)}</span>
      </figcaption>
    </figure>
  );
}

async function StatsView({ searchParams }: { searchParams: PageProps<'/admin/stats'>['searchParams'] }) {
  await requireStaff('/admin/stats');
  const wanted = String((await searchParams).days ?? '');
  const days = RANGES.find((r) => String(r) === wanted) ?? 30;
  const s = check(await serviceClient().rpc('site_stats', { p_days: days }), 'site_stats') as unknown as Stats;
  const change = s.prev_views ? Math.round((100 * (s.views - s.prev_views)) / s.prev_views) : null;

  return (
    <>
      <header className="admin__head">
        <h1>Stats</h1>
        <p className="muted">Visits, emails and RSVPs. Counted by the site itself, without cookies.</p>
      </header>
      <nav className="chips" aria-label="Period">
        {RANGES.map((r) => (
          <Link key={r} href={`/admin/stats?days=${r}`} aria-current={r === days ? 'true' : undefined}>
            {r === 365 ? 'Past year' : `Past ${r} days`}
          </Link>
        ))}
      </nav>

      <div className="stat-row stat-row--four">
        <div className="stat">
          <span className="stat__num">{n(s.views)}</span>
          <span className="stat__label">page views{change !== null && ` (${change >= 0 ? '+' : ''}${change}%)`}</span>
        </div>
        <div className="stat">
          <span className="stat__num">{n(s.visitors)}</span>
          <span className="stat__label">daily visitors, added up</span>
        </div>
        <div className="stat">
          <span className="stat__num">{n(s.rsvps)}</span>
          <span className="stat__label">RSVPs</span>
        </div>
        <div className="stat">
          <span className="stat__num">{n(s.new_subscribers)}</span>
          <span className="stat__label">new subscribers · {n(s.unsubscribes)} left</span>
        </div>
      </div>

      <section className="panel">
        <h2>Views per day</h2>
        <DailyChart days={s.days} />
      </section>

      <section className="panel">
        <h2>Emails</h2>
        {s.emails.length === 0 ? (
          <p className="prose">No emails sent yet.</p>
        ) : (
          <div className="stats-scroll">
            <table className="stats-table">
              <thead>
                <tr>
                  <th>Email</th>
                  <th>Sent</th>
                  <th>Opened</th>
                  <th>Clicked</th>
                  <th>Failed</th>
                </tr>
              </thead>
              <tbody>
                {s.emails.map((e) => (
                  <tr key={e.id}>
                    <td>
                      {e.event_id ? <Link href={`/admin/events/${e.event_id}`}>{e.subject}</Link> : e.subject}
                      <span className="muted small"> {formatShortDay(e.sent_at)}</span>
                    </td>
                    <td>{n(e.sent)}</td>
                    <td>
                      {n(e.opened)} <span className="muted small">{pct(e.opened, e.sent)}</span>
                    </td>
                    <td>
                      {n(e.clicked)} <span className="muted small">{pct(e.clicked, e.sent)}</span>
                    </td>
                    <td>{n(e.failed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted small" style={{ marginTop: 10 }}>
          Opens are approximate: Apple Mail can count emails nobody read, and apps that block images hide real opens. Clicks are more reliable.
        </p>
      </section>

      <section className="panel">
        <h2>Events, all time</h2>
        <div className="stats-scroll">
          <table className="stats-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Views</th>
                <th>Going</th>
                <th>Waitlist</th>
                <th>Cancelled</th>
                <th>Checked in</th>
              </tr>
            </thead>
            <tbody>
              {s.events.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Link href={`/admin/events/${e.id}`}>{e.title}</Link>
                    <span className="muted small"> {formatShortDay(e.starts_at)}</span>
                  </td>
                  <td>{n(e.views)}</td>
                  <td>{n(e.going)}</td>
                  <td>{n(e.waitlist)}</td>
                  <td>{n(e.cancelled)}</td>
                  <td>{n(e.attended)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <div className="admin-grid">
        <section className="panel">
          <h2>Top pages</h2>
          <ul className="admin-list">
            {s.pages.map((p) => (
              <li key={p.path}>
                <Link href={p.path}>{p.path === '/' ? 'Home' : p.path}</Link>
                <span className="muted">{n(p.views)}</span>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>Where visitors came from</h2>
          <ul className="admin-list">
            {s.sources.map((x) => (
              <li key={x.source}>
                <span>{x.source || 'Direct or unknown'}</span>
                <span className="muted">{n(x.views)}</span>
              </li>
            ))}
          </ul>
          <p className="muted small" style={{ marginTop: 10 }}>{pct(s.mobile_views, s.views)} of views were on phones or tablets.</p>
        </section>
      </div>
    </>
  );
}

export default function StatsPage({ searchParams }: PageProps<'/admin/stats'>) {
  return (
    <Suspense fallback={<div className="admin-skeleton" />}>
      <StatsView searchParams={searchParams} />
    </Suspense>
  );
}
