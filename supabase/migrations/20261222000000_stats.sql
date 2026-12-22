-- Site statistics: page views, email opens and email link clicks.
--
-- No cookies and no IP addresses are stored. "Visitors" are counted with a
-- one-way hash that changes every day, so nobody can be followed from one day
-- to the next.

-- ---------------------------------------------------------------------------
-- Page views
-- ---------------------------------------------------------------------------
create table public.page_views (
  id bigint generated always as identity primary key,
  path text not null,
  visitor text not null,                     -- daily one-way hash
  source text not null default '',           -- referring site or utm_source; '' = direct; 'internal' = from another page here
  device text not null default 'desktop' check (device in ('desktop', 'mobile')),
  created_at timestamptz not null default now()
);
create index page_views_created_idx on public.page_views (created_at);
create index page_views_visitor_idx on public.page_views (visitor);
alter table public.page_views enable row level security;
create policy page_views_staff_read on public.page_views for select to authenticated using (public.is_staff());

-- Records a view of a real public page. Unknown addresses are ignored, and one
-- visitor can add at most 200 views a day, so the numbers can't easily be inflated.
create or replace function public.record_page_view(p_path text, p_visitor text, p_source text, p_device text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (
    p_path in ('/', '/events', '/mission', '/team', '/contact', '/donate')
    or exists (select 1 from events e where '/events/' || e.slug = p_path and e.status <> 'draft')
  ) then return; end if;
  if (select count(*) from page_views v where v.visitor = p_visitor) >= 200 then return; end if;
  insert into page_views (path, visitor, source, device) values (p_path, p_visitor, left(p_source, 100), p_device);
end $$;

-- ---------------------------------------------------------------------------
-- Email opens and clicks
-- ---------------------------------------------------------------------------
alter table public.email_sends
  add column token uuid not null unique default gen_random_uuid(),
  add column opened_at timestamptz,
  add column clicked_at timestamptz;

create table public.email_clicks (
  id bigint generated always as identity primary key,
  send_id bigint not null references public.email_sends (id) on delete cascade,
  url text not null,
  created_at timestamptz not null default now()
);
create index email_clicks_send_idx on public.email_clicks (send_id);
alter table public.email_clicks enable row level security;
create policy email_clicks_staff_read on public.email_clicks for select to authenticated using (public.is_staff());

create or replace function public.record_email_open(p_token uuid) returns void
language sql security definer set search_path = public as $$
  update email_sends set opened_at = now() where token = p_token and opened_at is null;
$$;

-- A click proves the email was opened, even when the mail app blocks images.
create or replace function public.record_email_click(p_token uuid, p_url text) returns void
language plpgsql security definer set search_path = public as $$
declare s bigint;
begin
  update email_sends set clicked_at = coalesce(clicked_at, now()), opened_at = coalesce(opened_at, now())
    where token = p_token returning id into s;
  if s is not null and (select count(*) from email_clicks where send_id = s) < 100 then
    insert into email_clicks (send_id, url) values (s, left(p_url, 500));
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Everything the Stats page shows, in one call. Days are Austin days.
-- ---------------------------------------------------------------------------
create or replace function public.site_stats(p_days int default 30) returns jsonb
language sql stable security definer set search_path = public as $$
  with bounds as (
    select (now() at time zone 'America/Chicago')::date as today,
           least(greatest(p_days, 1), 366) as n
  ), span as (
    select today, n,
           ((today - (n - 1))::timestamp at time zone 'America/Chicago') as since,
           ((today - (2 * n - 1))::timestamp at time zone 'America/Chicago') as before
    from bounds
  ), v as (
    select p.*, (p.created_at at time zone 'America/Chicago')::date as day from page_views p, span where p.created_at >= span.since
  )
  select jsonb_build_object(
    'views', (select count(*) from v),
    'visitors', (select count(distinct visitor) from v),
    'prev_views', (select count(*) from page_views p, span where p.created_at >= span.before and p.created_at < span.since),
    'mobile_views', (select count(*) from v where device = 'mobile'),
    'new_subscribers', (select count(*) from people p, span where p.subscribed and p.created_at >= span.since),
    'unsubscribes', (select count(*) from people p, span where p.unsubscribed_at >= span.since),
    'rsvps', (select count(*) from rsvps r, span where r.created_at >= span.since and r.status <> 'cancelled'),
    'days', (select jsonb_agg(jsonb_build_object('day', d::date, 'views', (select count(*) from v where v.day = d::date),
                                                 'visitors', (select count(distinct visitor) from v where v.day = d::date)) order by d)
             from span, generate_series(span.today - (span.n - 1), span.today, interval '1 day') d),
    'pages', (select coalesce(jsonb_agg(x order by x.views desc, x.path), '[]') from
               (select path, count(*) as views, count(distinct visitor) as visitors from v group by path order by 2 desc, 1 limit 12) x),
    'sources', (select coalesce(jsonb_agg(x order by x.views desc, x.source), '[]') from
               (select source, count(*) as views from v where source <> 'internal' group by source order by 2 desc, 1 limit 10) x),
    'emails', (select coalesce(jsonb_agg(x order by x.sent_at desc), '[]') from
               (select c.id, c.kind, c.subject, c.event_id, coalesce(c.sent_at, c.started_at) as sent_at,
                       count(s.id) filter (where s.status = 'sent') as sent,
                       count(s.id) filter (where s.status = 'sent' and s.opened_at is not null) as opened,
                       count(s.id) filter (where s.status = 'sent' and s.clicked_at is not null) as clicked,
                       count(s.id) filter (where s.status = 'failed') as failed
                from email_campaigns c join email_sends s on s.campaign_id = c.id
                group by c.id order by coalesce(c.sent_at, c.started_at) desc limit 20) x),
    'events', (select coalesce(jsonb_agg(x order by x.starts_at desc), '[]') from
               (select e.id, e.title, e.starts_at,
                       (select count(*) from page_views p where p.path = '/events/' || e.slug) as views,
                       (select count(*) from rsvps r where r.event_id = e.id and r.status = 'going') as going,
                       (select count(*) from rsvps r where r.event_id = e.id and r.status = 'waitlist') as waitlist,
                       (select count(*) from rsvps r where r.event_id = e.id and r.status = 'cancelled') as cancelled,
                       (select count(*) from rsvps r where r.event_id = e.id and r.checked_in_at is not null) as attended
                from events e where e.status <> 'draft' order by e.starts_at desc limit 12) x)
  );
$$;

-- Only the server may call these.
revoke execute on function public.record_page_view(text, text, text, text), public.record_email_open(uuid),
  public.record_email_click(uuid, text), public.site_stats(int) from public, anon, authenticated;
grant execute on function public.record_page_view(text, text, text, text), public.record_email_open(uuid),
  public.record_email_click(uuid, text), public.site_stats(int) to service_role;
