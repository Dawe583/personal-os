-- Run with psql -v ON_ERROR_STOP=1 -f scripts/test-sync-extra.sql after applying the migrations.
begin;

insert into auth.users (id) values
  ('740927ae-4f20-49cc-8568-91b48f09e771'),
  ('740927ae-4f20-49cc-8568-91b48f09e772');

set local role authenticated;
select set_config('request.jwt.claim.sub', '740927ae-4f20-49cc-8568-91b48f09e771', true);

do $$
declare
  a uuid := auth.uid();
begin
  assert not public.sync_extra_available(a);
  begin
    perform public.sync_extra_pull(a, 0, 1);
    raise exception 'disabled endpoint was readable';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
update public.sync_extra_config set enabled = true;

set local role authenticated;
do $$
declare
  a uuid := auth.uid();
  b uuid := '740927ae-4f20-49cc-8568-91b48f09e772';
  habit jsonb := '{"id":"shared","name":"Read","emoji":"r","color":"blue","days":[0,3],"log":["2024-02-29"],"createdAt":"2024-02-29T00:00:00Z"}';
  goal jsonb := '{"id":"shared","title":"Read","target":10,"current":2,"unit":"books","color":"blue","milestones":[{"id":"m","title":"Start","done":true}],"createdAt":"2024-02-29T00:00:00Z"}';
  op jsonb := jsonb_build_object('op', gen_random_uuid(), 'kind', 'habit', 'id', 'shared', 'base', null, 'data', habit);
  result jsonb;
begin
  assert public.sync_extra_available(a) and not public.sync_extra_available(b);
  assert not has_table_privilege('authenticated', 'public.sync_extra_records', 'SELECT,INSERT,UPDATE,DELETE');
  assert not has_function_privilege('anon', 'public.sync_extra_pull(uuid,bigint,integer)', 'EXECUTE');
  begin
    perform public.sync_extra_push(b, jsonb_build_array(op));
    raise exception 'request accepted a different session owner';
  exception when insufficient_privilege then null;
  end;

  result := public.sync_extra_push(a, jsonb_build_array(op));
  assert result -> 0 ->> 'status' = 'applied' and result -> 0 ->> 'rev' = '1';
  assert public.sync_extra_push(a, jsonb_build_array(op)) = result;
  result := public.sync_extra_push(a, jsonb_build_array(op || jsonb_build_object('op', gen_random_uuid(), 'kind', 'goal', 'data', goal)));
  assert result -> 0 ->> 'status' = 'applied' and result -> 0 ->> 'rev' = '2';
  assert public.sync_extra_counts(a) = '{"habit":1,"goal":1}'::jsonb;
  assert public.sync_extra_pull(a, 0, 1) -> 0 ->> 'kind' = 'habit';
  assert public.sync_extra_pull(a, 1, 1) -> 0 ->> 'kind' = 'goal';
  assert public.sync_extra_pull(a, 2, 1) = '[]'::jsonb;
  assert not exists(select 1 from public.sync_records);
  result := public.sync_push(jsonb_build_array(jsonb_build_object('op', gen_random_uuid(), 'kind', 'note', 'id', 'n', 'base', null, 'data', '{"id":"n"}'::jsonb)));
  assert result -> 0 ->> 'rev' = '1';
  assert (select count(*) from public.sync_records where kind = 'note') = 1;

  begin
    perform public.sync_extra_push(a, jsonb_build_array(op || jsonb_build_object('op', gen_random_uuid(), 'data', habit || '{"log":["2025-02-29"]}'::jsonb)));
    raise exception 'invalid date accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sync_extra_push(a, jsonb_build_array(op || jsonb_build_object('op', gen_random_uuid(), 'data', habit || '{"createdAt":"2025-02-29T00:00:00Z"}'::jsonb)));
    raise exception 'invalid creation time accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sync_extra_push(a, jsonb_build_array(op || jsonb_build_object('op', gen_random_uuid(), 'data', habit || '{"chat":"private"}'::jsonb)));
    raise exception 'unexpected payload field accepted';
  exception when invalid_parameter_value then null;
  end;

  result := public.sync_extra_push(a, jsonb_build_array(op || jsonb_build_object('op', gen_random_uuid(), 'base', 1, 'data', null)));
  assert result -> 0 ->> 'rev' = '3';
  result := public.sync_extra_push(a, jsonb_build_array(op || jsonb_build_object('op', gen_random_uuid(), 'base', 1)));
  assert result -> 0 ->> 'status' = 'conflict' and result -> 0 -> 'data' = 'null'::jsonb;
  assert public.sync_extra_counts(a) = '{"habit":0,"goal":1}'::jsonb;

  perform set_config('request.jwt.claim.sub', b::text, true);
  assert public.sync_extra_pull(b, 0, 500) = '[]'::jsonb;
  assert public.sync_extra_push(b, jsonb_build_array(op)) -> 0 ->> 'rev' = '1';
  begin
    perform public.sync_extra_pull(a, 0, 500);
    raise exception 'cross-account pull accepted';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;
update public.sync_extra_config set enabled = false;
set local role authenticated;
do $$
begin
  assert not public.sync_extra_available(auth.uid());
end;
$$;

rollback;
