-- Run after applying the migration in a local database. Rolls back all fixtures.
begin;
insert into auth.users (id) values
  ('bac0a593-5346-401d-9fc6-75a0f6e80001'), ('bac0a593-5346-401d-9fc6-75a0f6e80002');

do $$
declare
  pilot constant uuid := 'bac0a593-5346-401d-9fc6-75a0f6e80001';
  other constant uuid := 'bac0a593-5346-401d-9fc6-75a0f6e80002';
  address constant text := 'https://fcm.googleapis.com/push/test';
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

  update public.web_push_subscriptions set next_at = now() - interval '16 minutes' where endpoint = address;
  if exists (select 1 from public.web_push_claim(pilot)) then raise exception 'claimed stale slot'; end if;
  if (select next_at from public.web_push_subscriptions where endpoint = address) <= now()
    then raise exception 'stale slot was not advanced'; end if;

  update public.web_push_subscriptions set expires_at = now() where endpoint = address;
  if exists (select 1 from public.web_push_claim(pilot)) then raise exception 'claimed expired subscription'; end if;
  if exists (select 1 from public.web_push_subscriptions where endpoint = address)
    then raise exception 'expired subscription not deleted'; end if;
end $$;
rollback;
