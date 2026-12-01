begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');

do $$
begin
  assert not has_table_privilege('anon', 'public.booking_requests', 'select');
  assert not has_table_privilege('authenticated', 'public.booking_requests', 'select');
  assert not has_function_privilege('anon', 'public.booking_dashboard(integer)', 'execute');
  assert not has_function_privilege('anon', 'public.booking_publishing_holds()', 'execute');
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);

select set_config('booking.test_start', (((statement_timestamp() at time zone 'Europe/Prague')::date + 2 + time '10:00') at time zone 'Europe/Prague')::text, true);
select set_config('booking.test_a', public.booking_publish(
  'a', 'consultation', 'consultation', 60, 15, 'Europe/Prague',
  (current_setting('booking.test_start')::timestamptz at time zone 'Europe/Prague')::date,
  array[current_setting('booking.test_start')::timestamptz, current_setting('booking.test_start')::timestamptz + interval '2 hours']
)::text, true);
select set_config('booking.test_b', public.booking_publish(
  'b', 'call', 'call', 15, 0, 'Europe/Prague',
  (current_setting('booking.test_start')::timestamptz at time zone 'Europe/Prague')::date,
  array[current_setting('booking.test_start')::timestamptz + interval '1 hour 5 minutes']
)::text, true);

set local role anon;
do $$
declare
  a uuid := current_setting('booking.test_a')::uuid;
  b uuid := current_setting('booking.test_b')::uuid;
  first_slot timestamptz := current_setting('booking.test_start')::timestamptz;
  day date := (first_slot at time zone 'Europe/Prague')::date;
  available jsonb := public.booking_availability(a, day);
  v_a uuid := (available->>'version')::uuid;
  v_b uuid := (public.booking_availability(b, day)->>'version')::uuid;
  guest uuid := '00000000-0000-0000-0000-000000000003';
begin
  assert available->>'zone' = 'Europe/Prague';
  assert jsonb_array_length(available->'slots') = 2;
  assert not available ? 'owner' and not available ? 'guest_email';
  assert public.booking_reserve(a, gen_random_uuid(), first_slot, 'Guest A', 'a@example.com', gen_random_uuid()) = 'taken';
  assert public.booking_reserve(a, v_a, first_slot, 'Guest A', 'bad email', gen_random_uuid()) = 'invalid';
  assert public.booking_reserve(a, v_a, first_slot + interval '7 minutes', 'Guest A', 'a@example.com', gen_random_uuid()) = 'taken';
  assert public.booking_reserve(a, v_a, first_slot, 'Guest A', 'A@example.com', guest) = 'booked';
  assert public.booking_reserve(a, v_a, first_slot, 'Guest A', 'a@example.com', guest) = 'booked';
  assert public.booking_reserve(b, v_b, first_slot + interval '1 hour 5 minutes', 'Guest B', 'b@example.com', gen_random_uuid()) = 'taken';
  assert jsonb_array_length(public.booking_availability(b, day)->'slots') = 0;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000002', true);
do $$
begin
  assert jsonb_array_length(public.booking_dashboard()->'requests') = 0;
  assert jsonb_array_length(public.booking_dashboard()->'pages') = 0;
  assert public.booking_publishing_holds() = '[]'::jsonb;
end;
$$;
select public.booking_pause(current_setting('booking.test_a')::uuid);
select public.booking_decline('00000000-0000-0000-0000-000000000003');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
do $$
begin
  assert jsonb_array_length(public.booking_dashboard()->'requests') = 1;
  assert public.booking_dashboard() #>> '{requests,0,guest_email}' = 'a@example.com';
  assert jsonb_array_length(public.booking_publishing_holds()) = 1;
  assert not (public.booking_publishing_holds()->0 ? 'guest_email');
  assert (public.booking_availability(current_setting('booking.test_a')::uuid) is not null);
end;
$$;
select public.booking_decline('00000000-0000-0000-0000-000000000003');
select public.booking_pause(current_setting('booking.test_a')::uuid);

set local role anon;
do $$
declare
  b uuid := current_setting('booking.test_b')::uuid;
  first_slot timestamptz := current_setting('booking.test_start')::timestamptz;
  day date := (first_slot at time zone 'Europe/Prague')::date;
begin
  assert public.booking_availability(current_setting('booking.test_a')::uuid, day) is null;
  assert jsonb_array_length(public.booking_availability(b, day)->'slots') = 1;
end;
$$;

reset role;
-- Old or paused links do not consume the active limit; first-page requests stay bounded.
do $$
begin
  assert not exists (select 1 from public.booking_slots where page_id = current_setting('booking.test_a')::uuid);
  assert exists (select 1 from public.booking_slots where page_id = current_setting('booking.test_b')::uuid);
end;
$$;

insert into public.booking_pages (owner, rule_id, slug, kind, minutes, buffer, zone, last_day, expires_at)
select '00000000-0000-0000-0000-000000000001', 'old-' || i, 'old-' || i, 'call', 30, 0, 'UTC',
  current_date, statement_timestamp() - interval '1 day' from generate_series(1, 98) i;
insert into public.booking_slots (page_id, starts_at)
select id, statement_timestamp() from public.booking_pages where rule_id like 'old-%';

insert into public.booking_requests (id, page_id, owner, starts_at, ends_at, kind, buffer, guest_name, guest_email)
select gen_random_uuid(), current_setting('booking.test_a')::uuid, '00000000-0000-0000-0000-000000000001',
  current_setting('booking.test_start')::timestamptz + make_interval(days => i),
  current_setting('booking.test_start')::timestamptz + make_interval(days => i, mins => 30),
  'call', 0, 'Guest ' || i, 'a@example.com' from generate_series(1, 102) i;
update public.booking_pages set expires_at = statement_timestamp() - interval '2 days'
where id = current_setting('booking.test_a')::uuid;
update public.booking_pages set expires_at = statement_timestamp() - interval '3 days' where rule_id = 'old-1';
insert into public.booking_requests (id, page_id, owner, starts_at, ends_at, kind, buffer, guest_name, guest_email)
select gen_random_uuid(), id, owner, statement_timestamp() - interval '31 minutes',
  statement_timestamp() - interval '1 minute', 'call', 0, 'Recent guest', 'recent@example.com'
from public.booking_pages where rule_id = 'old-1';

set local role authenticated;
do $$
declare page uuid;
begin
  page := public.booking_publish('new', 'new', 'call', 30, 0, 'UTC', (statement_timestamp() at time zone 'UTC')::date, array[]::timestamptz[]);
  assert page is not null;
  assert jsonb_array_length(public.booking_dashboard()->'pages') = 2;
  assert jsonb_array_length(public.booking_dashboard()->'requests') = 101;
  assert jsonb_array_length(public.booking_dashboard(100)->'requests') = 2;
  assert public.booking_dashboard(100) #>> '{requests,0,guest_name}' = 'Guest 101';
  assert jsonb_array_length(public.booking_publishing_holds()) = 102;
end;
$$;

reset role;
do $$
begin
  assert (select count(*) from public.booking_pages) = 100;
  assert exists (select 1 from public.booking_requests where guest_email = 'recent@example.com');
  assert not public.booking_slot_is_free('00000000-0000-0000-0000-000000000001',
    statement_timestamp() + interval '1 minute', statement_timestamp() + interval '31 minutes', 1440);
  assert not exists (select 1 from public.booking_slots s join public.booking_pages p on p.id = s.page_id where p.rule_id like 'old-%');
end;
$$;

insert into public.booking_requests (id, page_id, owner, starts_at, ends_at, kind, buffer, guest_name, guest_email)
select gen_random_uuid(), id, owner, statement_timestamp() - interval '31 minutes',
  statement_timestamp() - interval '1 minute', 'call', 0, 'Recent guest', 'protected@example.com'
from public.booking_pages where rule_id like 'old-%' and rule_id <> 'old-1';

set local role authenticated;
do $$
begin
  perform public.booking_publish('over-limit', 'over-limit', 'call', 30, 0, 'UTC',
    (statement_timestamp() at time zone 'UTC')::date, array[]::timestamptz[]);
  assert false, 'expected a history limit error';
exception when sqlstate 'PBU02' then
  null;
end;
$$;

set local role anon;
do $$
declare
  b uuid := current_setting('booking.test_b')::uuid;
  first_slot timestamptz := current_setting('booking.test_start')::timestamptz;
  available jsonb := public.booking_availability(b, (first_slot at time zone 'Europe/Prague')::date);
begin
  assert public.booking_reserve(b, (available->>'version')::uuid, first_slot + interval '1 hour 5 minutes',
    'Actual guest', 'a@example.com', gen_random_uuid()) = 'booked';
end;
$$;

rollback;
