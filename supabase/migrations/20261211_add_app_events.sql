-- First-party usage analytics for Swift.
-- The browser may only INSERT events; nobody can read them through the public
-- API. Read them in the Supabase dashboard (SQL editor) or with the service key.

create table if not exists public.app_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  event text not null check (char_length(event) <= 60),
  path text check (char_length(path) <= 200),
  props jsonb not null default '{}'::jsonb,
  session_id text check (char_length(session_id) <= 80),
  user_id uuid
);

create index if not exists app_events_created_at_idx on public.app_events (created_at desc);
create index if not exists app_events_event_idx on public.app_events (event, created_at desc);

alter table public.app_events enable row level security;

drop policy if exists "anyone can log events" on public.app_events;
create policy "anyone can log events"
  on public.app_events
  for insert
  to anon, authenticated
  with check (
    char_length(event) <= 60
    and (user_id is null or user_id = auth.uid())
  );

-- No select/update/delete policies: events are write-only from the browser.

-- Daily summary you can query from the dashboard:
--   select * from public.app_daily_usage order by day desc limit 30;
create or replace view public.app_daily_usage
with (security_invoker = true) as
select
  date_trunc('day', created_at)::date as day,
  count(*) filter (where event = 'page_view')                        as page_views,
  count(distinct session_id)                                          as sessions,
  count(distinct user_id)                                             as signed_in_users,
  count(*) filter (where event = 'search')                            as searches,
  count(*) filter (where event = 'course_open')                       as course_opens,
  count(*) filter (where event = 'practice_start')                    as practice_sessions,
  count(*) filter (where event = 'practice_answer')                   as questions_answered
from public.app_events
group by 1;

revoke all on public.app_daily_usage from anon, authenticated;
