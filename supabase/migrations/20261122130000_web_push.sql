-- Daily Web Push metadata only. The Data API exposes nothing here to browser roles.
create table public.web_push_subscriptions (
  endpoint text primary key,
  owner uuid not null references auth.users(id) on delete cascade,
  p256dh text not null,
  auth_key text not null,
  wall_time time not null,
  zone text not null,
  revision uuid not null default gen_random_uuid(),
  starts_at timestamptz not null,
  next_at timestamptz not null,
  expires_at timestamptz not null
);

create index web_push_owner on public.web_push_subscriptions (owner);
create index web_push_due on public.web_push_subscriptions (next_at);

alter table public.web_push_subscriptions enable row level security;
revoke all on public.web_push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.web_push_subscriptions to service_role;

-- Resolve a repeated wall time to its first occurrence and a skipped time to
-- the first minute after the gap. Ordinary days need no series scan.
create function public.web_push_at(day date, wall_time time, zone text)
returns timestamptz
language plpgsql stable
set search_path = ''
as $$
declare
  wanted timestamp := day + wall_time;
  instant timestamptz := wanted at time zone zone;
  actual timestamp := instant at time zone zone;
  earlier timestamptz;
begin
  if actual > wanted then
    return (select min(i) from pg_catalog.generate_series(
      instant - (actual - wanted), instant, interval '1 minute'
    ) i where i at time zone zone >= wanted);
  end if;
  earlier := instant - (((instant - interval '24 hours') at time zone zone) + interval '24 hours' - wanted);
  if earlier < instant and earlier at time zone zone = wanted then
    return earlier;
  end if;
  return instant;
end;
$$;

create function public.web_push_next_after(now_at timestamptz, wall_time time, zone text)
returns timestamptz
language sql stable
set search_path = ''
as $$
  select case when today_at > now_at then today_at
    else public.web_push_at(day + 1, wall_time, zone)
  end
  from (select (now_at at time zone zone)::date as day) day
  cross join lateral (select public.web_push_at(day, wall_time, zone) as today_at) slot;
$$;

create function public.web_push_register(
  owner_id uuid, push_endpoint text, push_p256dh text, push_auth text,
  reminder_time time, reminder_zone text
)
returns table (starts_at timestamptz, expires_at timestamptz)
language plpgsql
set search_path = ''
as $$
declare
  now_at timestamptz := now();
  today date := (now_at at time zone reminder_zone)::date;
  previous public.web_push_subscriptions%rowtype;
  next_slot timestamptz;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 91811));
  delete from public.web_push_subscriptions s where s.owner = owner_id and s.expires_at <= now_at;
  select * into previous from public.web_push_subscriptions s where s.endpoint = push_endpoint for update;
  if found and previous.owner <> owner_id then return; end if;

  if previous.endpoint is null and (
    select count(*) from public.web_push_subscriptions s where s.owner = owner_id
  ) >= 5 then
    return;
  end if;

  if previous.endpoint is not null
    and previous.wall_time = reminder_time and previous.zone = reminder_zone
    and previous.p256dh = push_p256dh and previous.auth_key = push_auth
  then
    return query
      update public.web_push_subscriptions s set expires_at = now_at + interval '30 days'
      where s.endpoint = push_endpoint and s.owner = owner_id
      returning s.starts_at, s.expires_at;
    return;
  end if;

  next_slot := public.web_push_at(today + 1, reminder_time, reminder_zone);
  -- A change applies tomorrow; let today's already scheduled occurrence finish.
  if previous.starts_at <= now_at
    and (previous.next_at at time zone reminder_zone)::date = today
    and previous.next_at > now_at - interval '15 minutes'
  then next_slot := previous.next_at; end if;

  return query
    insert into public.web_push_subscriptions as s
      (endpoint, owner, p256dh, auth_key, wall_time, zone, starts_at, next_at, expires_at)
    values (push_endpoint, owner_id, push_p256dh, push_auth, reminder_time, reminder_zone,
      case when previous.starts_at <= now_at then previous.starts_at
        else public.web_push_at(today + 1, time '00:00', reminder_zone) end,
      next_slot, now_at + interval '30 days')
    on conflict (endpoint) do update set
      p256dh = excluded.p256dh, auth_key = excluded.auth_key,
      wall_time = excluded.wall_time, zone = excluded.zone, starts_at = excluded.starts_at,
      next_at = excluded.next_at, expires_at = excluded.expires_at, revision = gen_random_uuid()
    where s.owner = owner_id
    returning s.starts_at, s.expires_at;
end;
$$;

-- Claim before I/O: overlapping cron invocations cannot send one slot twice.
-- A stale occurrence advances to the next future slot without sending a backlog.
create function public.web_push_claim(owner_id uuid)
returns table (endpoint text, p256dh text, auth_key text, revision uuid, due_at timestamptz)
language plpgsql
set search_path = ''
as $$
begin
  delete from public.web_push_subscriptions s where s.expires_at <= now();
  return query
    with due as (
      select s.endpoint, s.next_at
      from public.web_push_subscriptions s
      where s.owner = owner_id and s.next_at <= now() and s.expires_at > now()
      order by s.next_at
      limit 5 for update skip locked
    ),
    claimed as (
      update public.web_push_subscriptions s
      set next_at = greatest(public.web_push_next_after(now(), s.wall_time, s.zone),
        public.web_push_at((due.next_at at time zone s.zone)::date + 1, s.wall_time, s.zone))
      from due where s.endpoint = due.endpoint
      returning s.endpoint, s.p256dh, s.auth_key, s.revision, due.next_at
    )
    select c.endpoint, c.p256dh, c.auth_key, c.revision, c.next_at
    from claimed c where c.next_at > now() - interval '15 minutes';
end;
$$;

revoke all on function public.web_push_at(date, time, text) from public, anon, authenticated;
revoke all on function public.web_push_next_after(timestamptz, time, text) from public, anon, authenticated;
revoke all on function public.web_push_register(uuid, text, text, text, time, text) from public, anon, authenticated;
revoke all on function public.web_push_claim(uuid) from public, anon, authenticated;
grant execute on function public.web_push_at(date, time, text) to service_role;
grant execute on function public.web_push_next_after(timestamptz, time, text) to service_role;
grant execute on function public.web_push_register(uuid, text, text, text, time, text) to service_role;
grant execute on function public.web_push_claim(uuid) to service_role;
