-- Who may reach each table and function through the Data API.
--
-- Supabase projects created since May 2026 no longer give the API roles access
-- to new tables automatically, so it has to be granted here. Without this the
-- site can't read or save anything on a new project. Row level security still
-- decides which rows each visitor sees.
--
-- A migration that adds a table must also grant access to it, the same way.

-- Start from nothing, so older projects (which granted everything) end up the same.
revoke all on all tables in schema public from anon, authenticated;

-- The server. It bypasses row level security.
grant select, insert, update, delete on all tables in schema public to service_role;

-- Visitors: the tables with public content.
grant select on
  public.site_content, public.team_members, public.collage_photos,
  public.events, public.votes, public.vote_options
to anon, authenticated;

-- Signed-in people: only what a policy covers.
grant select on
  public.people, public.person_emails, public.auth_links, public.staff, public.memberships,
  public.rsvps, public.messages, public.member_pages, public.email_campaigns, public.email_sends,
  public.ballots, public.site_content_revisions, public.contact_imports, public.page_views, public.email_clicks
to authenticated;
grant insert, update, delete on
  public.people, public.person_emails, public.staff, public.memberships,
  public.site_content, public.team_members, public.collage_photos, public.events, public.rsvps,
  public.messages, public.member_pages, public.email_campaigns, public.votes, public.vote_options
to authenticated;

-- Functions the policies call have to be callable by whoever runs the query.
grant execute on function
  public.current_person_id(), public.is_staff(public.staff_role), public.has_membership(public.membership_kind[])
to anon, authenticated, service_role;

-- Vote totals are for the server only: it hides them until the vote's settings
-- allow. The first migration took this away from anon and authenticated, but
-- every role still had it through PUBLIC.
revoke execute on function public.vote_tally(uuid), public.vote_transitions(uuid) from public, anon, authenticated;
grant execute on function public.vote_tally(uuid), public.vote_transitions(uuid) to service_role;

-- Run by the daily job (as the owner), never by visitors.
revoke execute on function public.retire_graduates() from public, anon, authenticated;
