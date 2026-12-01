create table public.booking_pages (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references auth.users on delete cascade,
  rule_id text not null,
  slug text not null,
  kind text not null,
  minutes integer not null,
  buffer integer not null,
  zone text not null,
  last_day date not null,
  expires_at timestamptz not null,
  published boolean not null default true,
  version uuid not null default gen_random_uuid(),
  unique (owner, rule_id)
);

create table public.booking_slots (
  page_id uuid not null references public.booking_pages on delete cascade,
  starts_at timestamptz not null,
  primary key (page_id, starts_at)
);

create table public.booking_requests (
  id uuid primary key,
  page_id uuid not null references public.booking_pages on delete cascade,
  owner uuid not null references auth.users on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  kind text not null,
  buffer integer not null,
  guest_name text not null,
  guest_email text not null,
  created_at timestamptz not null default clock_timestamp(),
  declined boolean not null default false
);
create index booking_requests_owner_start on public.booking_requests (owner, starts_at) where not declined;
create index booking_requests_page_created on public.booking_requests (page_id, created_at);

alter table public.booking_pages enable row level security;
alter table public.booking_slots enable row level security;
alter table public.booking_requests enable row level security;
revoke all on public.booking_pages, public.booking_slots, public.booking_requests from public, anon, authenticated;

-- Publishing, pausing, declining and reserving take the same transaction lock per host.
create function public.booking_lock(p_owner uuid)
returns void language sql set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('public-booking:' || p_owner::text, 0));
$$;

create function public.booking_publish(
  p_rule text, p_slug text, p_kind text, p_minutes integer, p_buffer integer,
  p_zone text, p_last_day date, p_slots timestamptz[]
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  host uuid := auth.uid();
  page uuid;
  local_today date;
  cutoff timestamptz := statement_timestamp();
begin
  if host is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  if p_zone is null or length(p_zone) > 80 or not exists (select 1 from pg_timezone_names where name = p_zone)
    then raise exception 'invalid booking time zone' using errcode = '22023'; end if;
  local_today := (cutoff at time zone p_zone)::date;
  if p_rule is null or length(p_rule) not between 1 and 100
    or p_slug is null or length(p_slug) > 60 or p_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
    or p_kind is null or p_kind not in ('call', 'consultation', 'onsite', 'other')
    or p_minutes is null or p_minutes not between 5 and 1440
    or p_buffer is null or p_buffer not between 0 and 1440
    or p_last_day is null or p_last_day not between local_today and local_today + 90
    or p_slots is null or cardinality(p_slots) > 27000
    or exists (select 1 from unnest(p_slots) as s where s is null or not isfinite(s))
  then raise exception 'invalid availability' using errcode = '22023'; end if;

  perform public.booking_lock(host);
  if not exists (select 1 from public.booking_pages where owner = host and rule_id = p_rule and published and expires_at > cutoff)
    and (select count(*) from public.booking_pages where owner = host and published and expires_at > cutoff) >= 50
  then raise exception 'booking page limit reached' using errcode = 'PBU01'; end if;

  delete from public.booking_slots s using public.booking_pages p
  where s.page_id = p.id and p.owner = host and (not p.published or p.expires_at <= cutoff);

  if not exists (select 1 from public.booking_pages where owner = host and rule_id = p_rule)
    and (select count(*) from public.booking_pages where owner = host) >= 100
  then
    delete from public.booking_pages where id = (
      select p.id from public.booking_pages p
      where p.owner = host and (not p.published or p.expires_at <= cutoff)
        -- A different link may use the maximum 1440-minute buffer.
        and not exists (select 1 from public.booking_requests r
          where r.page_id = p.id and not r.declined and r.ends_at > cutoff - interval '24 hours')
      order by p.expires_at, p.id limit 1
    );
    if not found then raise exception 'booking history limit reached' using errcode = 'PBU02'; end if;
  end if;

  insert into public.booking_pages (owner, rule_id, slug, kind, minutes, buffer, zone, last_day, expires_at)
  values (host, p_rule, p_slug, p_kind, p_minutes, p_buffer, p_zone, p_last_day, cutoff + interval '7 days')
  on conflict (owner, rule_id) do update set
    slug = excluded.slug, kind = excluded.kind, minutes = excluded.minutes, buffer = excluded.buffer,
    zone = excluded.zone, last_day = excluded.last_day, expires_at = excluded.expires_at, published = true,
    version = excluded.version
  returning id into page;
  delete from public.booking_slots where page_id = page;
  insert into public.booking_slots (page_id, starts_at)
  select distinct page, s from unnest(p_slots) as s
  where s > cutoff and s + make_interval(mins => p_minutes) <= ((p_last_day + 1)::timestamp at time zone p_zone);
  return page;
end;
$$;

create function public.booking_pause(p_page uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare host uuid := auth.uid();
begin
  if host is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  perform public.booking_lock(host);
  update public.booking_pages set published = false where owner = host and id = p_page;
  if found then delete from public.booking_slots where page_id = p_page; end if;
end;
$$;

create function public.booking_decline(p_request uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare host uuid := auth.uid();
begin
  if host is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  perform public.booking_lock(host);
  update public.booking_requests set declined = true where owner = host and id = p_request;
end;
$$;

create function public.booking_dashboard(p_offset integer default 0)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pages', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'rule_id', rule_id, 'slug', slug, 'zone', zone,
      'published', true, 'expires_at', expires_at
    ) order by slug) from public.booking_pages where owner = auth.uid() and published and expires_at > statement_timestamp()), '[]'::jsonb),
    'requests', coalesce((select jsonb_agg(to_jsonb(r) - 'owner' - 'buffer' - 'declined' order by r.starts_at, r.id) from (
      select * from public.booking_requests
      where owner = auth.uid() and not declined and ends_at >= statement_timestamp()
      order by starts_at, id limit 101 offset greatest(0, p_offset)
    ) r), '[]'::jsonb)
  );
$$;

create function public.booking_publishing_holds()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'starts_at', starts_at, 'ends_at', ends_at)), '[]'::jsonb)
  from public.booking_requests
  where owner = auth.uid() and not declined and ends_at >= statement_timestamp();
$$;

create function public.booking_slot_is_free(p_owner uuid, p_start timestamptz, p_end timestamptz, p_buffer integer)
returns boolean language sql stable set search_path = '' as $$
  select not exists (
    select 1 from public.booking_requests r where r.owner = p_owner and not declined
      and r.starts_at > p_start - interval '2 days'
      and r.starts_at < p_end + interval '1 day'
      and p_start < r.ends_at + make_interval(mins => greatest(r.buffer, p_buffer))
      and p_end > r.starts_at - make_interval(mins => greatest(r.buffer, p_buffer))
  );
$$;

create function public.booking_availability(p_page uuid, p_day date default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  page public.booking_pages;
  today date;
  picked date;
begin
  select * into page from public.booking_pages where id = p_page and published and expires_at > statement_timestamp();
  if not found then return null; end if;
  today := (statement_timestamp() at time zone page.zone)::date;
  picked := greatest(today, least(coalesce(p_day, today), greatest(today, page.last_day)));
  return jsonb_build_object(
    'kind', page.kind, 'zone', page.zone, 'minutes', page.minutes, 'version', page.version,
    'day', picked, 'min_day', today, 'max_day', greatest(today, page.last_day),
    'slots', coalesce((select jsonb_agg(s.starts_at order by s.starts_at)
      from public.booking_slots s where s.page_id = page.id
        and s.starts_at > statement_timestamp()
        and s.starts_at >= (picked::timestamp at time zone page.zone)
        and s.starts_at < ((picked + 1)::timestamp at time zone page.zone)
        and public.booking_slot_is_free(page.owner, s.starts_at, s.starts_at + make_interval(mins => page.minutes), page.buffer)
    ), '[]'::jsonb)
  );
end;
$$;

create function public.booking_reserve(p_page uuid, p_version uuid, p_start timestamptz, p_name text, p_email text, p_attempt uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  page public.booking_pages;
  cutoff timestamptz;
  finish timestamptz;
begin
  p_name := btrim(p_name);
  p_email := lower(btrim(p_email));
  if p_attempt is null or p_start is null or not isfinite(p_start)
    or p_name is null or length(p_name) not between 1 and 120 or p_name ~ '[[:cntrl:]]'
    or p_email is null or length(p_email) > 254 or p_email !~ '^[^[:space:][:cntrl:]@]+@[^[:space:][:cntrl:]@]+[.][^[:space:][:cntrl:]@]+$'
  then return 'invalid'; end if;
  select * into page from public.booking_pages where id = p_page;
  if not found then return 'unavailable'; end if;
  perform public.booking_lock(page.owner);
  cutoff := clock_timestamp();
  if exists (select 1 from public.booking_requests where id = p_attempt and page_id = p_page
    and starts_at = p_start and guest_email = p_email and guest_name = p_name and not declined)
  then return 'booked'; end if;
  select * into page from public.booking_pages where id = p_page and published and expires_at > cutoff;
  if not found then return 'unavailable'; end if;
  finish := p_start + make_interval(mins => page.minutes);
  if p_version is distinct from page.version or p_start <= cutoff or not exists (
    select 1 from public.booking_slots where page_id = p_page and starts_at = p_start
  ) or not public.booking_slot_is_free(page.owner, p_start, finish, page.buffer)
  then return 'taken'; end if;
  if (select count(*) from public.booking_requests where page_id = p_page and created_at > cutoff - interval '10 minutes') >= 10
  then return 'limit'; end if;
  insert into public.booking_requests (id, page_id, owner, starts_at, ends_at, kind, buffer, guest_name, guest_email)
  values (p_attempt, p_page, page.owner, p_start, finish, page.kind, page.buffer, p_name, p_email)
  on conflict (id) do nothing;
  if not found then return 'invalid'; end if;
  return 'booked';
end;
$$;

revoke all on function public.booking_lock(uuid), public.booking_slot_is_free(uuid, timestamptz, timestamptz, integer),
  public.booking_publish(text, text, text, integer, integer, text, date, timestamptz[]), public.booking_pause(uuid),
  public.booking_decline(uuid), public.booking_dashboard(integer), public.booking_publishing_holds(), public.booking_availability(uuid, date),
  public.booking_reserve(uuid, uuid, timestamptz, text, text, uuid) from public, anon, authenticated;
grant execute on function public.booking_publish(text, text, text, integer, integer, text, date, timestamptz[]),
  public.booking_pause(uuid), public.booking_decline(uuid), public.booking_dashboard(integer), public.booking_publishing_holds() to authenticated;
grant execute on function public.booking_availability(uuid, date),
  public.booking_reserve(uuid, uuid, timestamptz, text, text, uuid) to anon, authenticated;
