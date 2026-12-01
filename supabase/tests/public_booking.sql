begin;

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');

do $$
begin
  assert not has_table_privilege('anon', 'public.booking_requests', 'select');
  assert not has_table_privilege('authenticated', 'public.booking_requests', 'select');
  assert not has_function_privilege('anon', 'public.booking_dashboard()', 'execute');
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
end;
$$;
select public.booking_pause(current_setting('booking.test_a')::uuid);
select public.booking_decline('00000000-0000-0000-0000-000000000003');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
do $$
begin
  assert jsonb_array_length(public.booking_dashboard()->'requests') = 1;
  assert public.booking_dashboard() #>> '{requests,0,guest_email}' = 'a@example.com';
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

rollback;
