-- Run after applying the migration in a local database. Rolls back all fixtures.
begin;
insert into auth.users (id) values
  ('bac0a593-5346-401d-9fc6-75a0f6e80001'), ('bac0a593-5346-401d-9fc6-75a0f6e80002');

do $$
declare
  pilot constant uuid := 'bac0a593-5346-401d-9fc6-75a0f6e80001';
  other constant uuid := 'bac0a593-5346-401d-9fc6-75a0f6e80002';
  address constant text := 'https://fcm.googleapis.com/push/test';
  test_zone constant text := case when (now() at time zone 'UTC')::time between time '01:00' and time '23:00' then 'UTC' else 'Etc/GMT+12' end;
  today constant date := (now() at time zone test_zone)::date;
  evening constant timestamptz := public.web_push_at(today, time '23:59', test_zone);
  first_slot timestamptz;
begin
  if has_table_privilege('anon', 'public.web_push_subscriptions', 'select')
    or has_table_privilege('authenticated', 'public.web_push_subscriptions', 'select')
    or has_function_privilege('authenticated', 'public.web_push_claim(uuid)', 'execute')
    or has_function_privilege('authenticated', 'public.web_push_register(uuid,text,text,text,time,text)', 'execute')
    or not has_function_privilege('service_role', 'public.web_push_claim(uuid)', 'execute')
  then raise exception 'invalid privileges'; end if;

  if public.web_push_at(date '2026-03-29', time '02:30', 'Europe/Prague') <> timestamptz '2026-03-29 01:00Z'
    or public.web_push_at(date '2026-10-25', time '02:30', 'Europe/Prague') <> timestamptz '2026-10-25 00:30Z'
    or public.web_push_at(date '2026-12-01', time '09:00', 'Europe/Prague') <> timestamptz '2026-12-01 08:00Z'
  then raise exception 'wrong time zone conversion'; end if;

  if public.web_push_next_after(timestamptz '2026-03-03 00:01+01', time '23:59', 'Europe/Prague')
       <> timestamptz '2026-03-03 23:59+01'
    or public.web_push_next_after(timestamptz '2026-03-03 23:59+01', time '23:59', 'Europe/Prague')
       <> timestamptz '2026-03-04 23:59+01'
  then raise exception 'skipped or repeated the next slot across midnight'; end if;

  perform public.web_push_register(pilot, address, 'key', 'auth', time '09:00', 'Europe/Prague');
  select next_at into first_slot from public.web_push_subscriptions where endpoint = address;
  if first_slot <= now() or first_slot is null then raise exception 'sent on the opt-in day'; end if;
  if exists (select 1 from public.web_push_register(other, address, 'key', 'auth', time '09:00', 'Europe/Prague'))
    then raise exception 'endpoint stolen'; end if;
  if exists (select 1 from public.web_push_claim(pilot)) then raise exception 'claimed future slot'; end if;

  update public.web_push_subscriptions set next_at = now() - interval '1 minute' where endpoint = address;
  if exists (select 1 from public.web_push_claim(other)) then raise exception 'claimed other owner'; end if;
  if (select count(*) from public.web_push_claim(pilot)) <> 1 then raise exception 'failed to claim slot'; end if;
  if exists (select 1 from public.web_push_claim(pilot)) then raise exception 'claimed twice'; end if;
  select next_at into first_slot from public.web_push_subscriptions where endpoint = address;
  perform public.web_push_register(pilot, address, 'key', 'auth', time '09:00', 'Europe/Prague');
  if not exists (select 1 from public.web_push_subscriptions where endpoint = address and next_at = first_slot)
    then raise exception 'enrollment retry rescheduled slot'; end if;

  update public.web_push_subscriptions
    set zone = test_zone, wall_time = time '23:59',
      next_at = public.web_push_at(today - 1, time '23:59', test_zone)
    where endpoint = address;
  if exists (select 1 from public.web_push_claim(pilot)) then raise exception 'claimed stale slot'; end if;
  if (select next_at from public.web_push_subscriptions where endpoint = address) is distinct from evening
    then raise exception 'stale slot skipped a future slot today'; end if;

  first_slot := now();
  update public.web_push_subscriptions set next_at = first_slot, starts_at = first_slot - interval '1 day' where endpoint = address;
  perform public.web_push_register(pilot, address, 'key', 'auth', time '23:58', test_zone);
  if (select next_at from public.web_push_subscriptions where endpoint = address) is distinct from first_slot
    then raise exception 'schedule edit dropped today''s slot'; end if;
  if (select count(*) from public.web_push_claim(pilot)) <> 1 then raise exception 'edited schedule did not dispatch today'; end if;
  if (select next_at from public.web_push_subscriptions where endpoint = address)
       is distinct from public.web_push_at(today + 1, time '23:58', test_zone)
    then raise exception 'schedule edit did not take effect tomorrow'; end if;

  update public.web_push_subscriptions set starts_at = now() + interval '1 second',
    next_at = now() + interval '2 seconds', zone = 'Europe/Prague' where endpoint = address;
  perform public.web_push_register(pilot, address, 'key', 'auth', time '23:58', test_zone);
  if not exists (select 1 from public.web_push_subscriptions where endpoint = address
    and starts_at = public.web_push_at(today + 1, time '00:00', test_zone)
    and next_at = public.web_push_at(today + 1, time '23:58', test_zone))
  then raise exception 'zone edit scheduled the first push on the opt-in day'; end if;

  update public.web_push_subscriptions set expires_at = now() where endpoint = address;
  if exists (select 1 from public.web_push_claim(pilot)) then raise exception 'claimed expired subscription'; end if;
  if exists (select 1 from public.web_push_subscriptions where endpoint = address)
    then raise exception 'expired subscription not deleted'; end if;
  if has_table_privilege('anon', 'public.web_push_digests', 'select')
    or has_table_privilege('authenticated', 'public.web_push_digests', 'select')
    or not has_table_privilege('service_role', 'public.web_push_digests', 'insert')
  then raise exception 'digests exposed to browser roles'; end if;
  perform public.web_push_register(pilot, address || '/quiet', 'key', 'auth', time '09:00', 'Europe/Prague');
  if not (select private_payload from public.web_push_subscriptions where endpoint = address || '/quiet')
    then raise exception 'new subscriptions must default to private payloads'; end if;
  begin
    update public.web_push_subscriptions set quiet_start = time '22:00' where endpoint = address || '/quiet';
    raise exception 'accepted half a quiet-hours range';
  exception when check_violation then null;
  end;
  begin
    insert into public.web_push_digests (endpoint, day, tasks, habits, meetings) values (address || '/quiet', today, 1000, 0, 0);
    raise exception 'accepted an out-of-range digest count';
  exception when check_violation then null;
  end;
  insert into public.web_push_digests (endpoint, day, tasks, habits, meetings) values (address || '/quiet', today, 3, 2, 1);
  delete from public.web_push_subscriptions where endpoint = address || '/quiet';
  if exists (select 1 from public.web_push_digests) then raise exception 'digest outlived its subscription'; end if;
end $$;
rollback;
