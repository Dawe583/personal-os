-- Habits and goals have their own revision stream so v1 clients never page over unknown kinds.
create table public.sync_extra_config (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into public.sync_extra_config default values;

create table public.sync_extra_owners (
  owner uuid primary key references auth.users (id) on delete cascade,
  rev bigint not null default 0
);

create table public.sync_extra_records (
  owner uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('habit', 'goal')),
  id text not null check (char_length(id) between 1 and 100),
  rev bigint not null,
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 262144)),
  primary key (owner, kind, id)
);
create index sync_extra_records_owner_rev on public.sync_extra_records (owner, rev);

create table public.sync_extra_ops (
  owner uuid not null references auth.users (id) on delete cascade,
  op_id uuid not null,
  rev bigint not null,
  created_at timestamptz not null default now(),
  primary key (owner, op_id)
);

alter table public.sync_extra_config enable row level security;
alter table public.sync_extra_owners enable row level security;
alter table public.sync_extra_records enable row level security;
alter table public.sync_extra_ops enable row level security;
revoke all on public.sync_extra_config, public.sync_extra_owners, public.sync_extra_records, public.sync_extra_ops from public, anon, authenticated;

create function public.sync_extra_available(expected_owner uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select coalesce(auth.uid() = expected_owner, false)
    and exists(select 1 from public.sync_extra_config where singleton and enabled);
$$;

create function public.sync_extra_require_access(expected_owner uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not public.sync_extra_available(expected_owner) then
    raise exception 'sync extension unavailable for this account' using errcode = '42501';
  end if;
end;
$$;

create function public.sync_extra_day(value jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  day text := value #>> '{}';
begin
  return coalesce(jsonb_typeof(value) = 'string' and day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    and (day::date)::text is not null, false);
exception when datetime_field_overflow or invalid_datetime_format then
  return false;
end;
$$;

create function public.sync_extra_valid(kind text, id text, payload jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
begin
  if coalesce(kind, '') not in ('habit', 'goal') or coalesce(char_length(id), 0) not between 1 and 100 then
    return false;
  end if;
  if payload = 'null'::jsonb then return true; end if;
  if jsonb_typeof(payload) is distinct from 'object'
    or octet_length(payload::text) > 262144
    or payload -> 'id' is distinct from to_jsonb(id)
    or jsonb_typeof(payload -> 'color') is distinct from 'string'
    or jsonb_typeof(payload -> 'createdAt') is distinct from 'string'
    or (payload ->> 'createdAt') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T([01][0-9]|2[0-3]):[0-5][0-9]:[0-5][0-9]([.][0-9]{3})?Z$'
    or not public.sync_extra_day(to_jsonb(left(payload ->> 'createdAt', 10))) then
    return false;
  end if;
  if kind = 'habit' then
    if payload - array['id', 'name', 'emoji', 'color', 'days', 'log', 'archived', 'createdAt'] <> '{}'::jsonb
      or jsonb_typeof(payload -> 'name') is distinct from 'string'
      or jsonb_typeof(payload -> 'emoji') is distinct from 'string'
      or jsonb_typeof(payload -> 'days') is distinct from 'array'
      or jsonb_typeof(payload -> 'log') is distinct from 'array'
      or (payload ? 'archived' and jsonb_typeof(payload -> 'archived') <> 'boolean') then
      return false;
    end if;
    return not exists(select 1 from jsonb_array_elements(payload -> 'days') as d(value)
        where d.value not in ('0'::jsonb, '1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb, '6'::jsonb))
      and not exists(select 1 from jsonb_array_elements(payload -> 'log') as d(value)
        where not public.sync_extra_day(d.value));
  end if;
  if payload - array['id', 'title', 'why', 'target', 'current', 'unit', 'due', 'color', 'milestones', 'createdAt'] <> '{}'::jsonb
    or jsonb_typeof(payload -> 'title') is distinct from 'string'
    or jsonb_typeof(payload -> 'unit') is distinct from 'string'
    or jsonb_typeof(payload -> 'target') is distinct from 'number'
    or jsonb_typeof(payload -> 'current') is distinct from 'number'
    or jsonb_typeof(payload -> 'milestones') is distinct from 'array'
    or (payload ? 'why' and jsonb_typeof(payload -> 'why') <> 'string')
    or (payload ? 'due' and not public.sync_extra_day(payload -> 'due')) then
    return false;
  end if;
  return (payload ->> 'target')::numeric > 0
    and (payload ->> 'target')::numeric <= 1.7976931348623157e308
    and (payload ->> 'current')::numeric between 0 and (payload ->> 'target')::numeric
    and not exists(select 1 from jsonb_array_elements(payload -> 'milestones') as m(value)
      where jsonb_typeof(m.value) <> 'object'
        or case when jsonb_typeof(m.value) = 'object' then
          m.value - array['id', 'title', 'done'] <> '{}'::jsonb
          or jsonb_typeof(m.value -> 'id') is distinct from 'string'
          or char_length(m.value ->> 'id') not between 1 and 100
          or jsonb_typeof(m.value -> 'title') is distinct from 'string'
          or jsonb_typeof(m.value -> 'done') is distinct from 'boolean'
        else false end)
    and not exists(select 1 from jsonb_array_elements(payload -> 'milestones') as m(value)
      group by m.value ->> 'id' having count(*) > 1);
end;
$$;

create function public.sync_extra_counts(expected_owner uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_extra_require_access(expected_owner);
  return (
    select jsonb_build_object('habit', count(*) filter (where kind = 'habit'), 'goal', count(*) filter (where kind = 'goal'))
    from public.sync_extra_records
    where owner = expected_owner and data is not null
  );
end;
$$;

create function public.sync_extra_pull(expected_owner uuid, after_rev bigint, page_size integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_extra_require_access(expected_owner);
  if after_rev is null or after_rev < 0 or page_size is null or page_size not between 1 and 500 then
    raise exception 'invalid page' using errcode = '22023';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.rev), '[]'::jsonb)
    from (
      select kind, id, rev, data from public.sync_extra_records
      where owner = expected_owner and rev > after_rev
      order by rev limit page_size
    ) r
  );
end;
$$;

create function public.sync_extra_push(expected_owner uuid, ops jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  body jsonb;
  op_id uuid;
  existing public.sync_extra_records%rowtype;
  next_rev bigint;
  base bigint;
  results jsonb := '[]'::jsonb;
  done_rev bigint;
begin
  perform public.sync_extra_require_access(expected_owner);
  if jsonb_typeof(ops) is distinct from 'array' or jsonb_array_length(ops) > 100 then
    raise exception 'ops must be an array of at most 100 operations' using errcode = '22023';
  end if;
  insert into public.sync_extra_owners (owner) values (expected_owner) on conflict (owner) do nothing;
  select rev into next_rev from public.sync_extra_owners where owner = expected_owner for update;

  for body in select * from jsonb_array_elements(ops) loop
    if jsonb_typeof(body -> 'op') is distinct from 'string'
      or jsonb_typeof(body -> 'id') is distinct from 'string'
      or coalesce(jsonb_typeof(body -> 'base'), '') not in ('number', 'null')
      or (body ->> 'base')::bigint < 0
      or not public.sync_extra_valid(body ->> 'kind', body ->> 'id', body -> 'data') then
      raise exception 'invalid operation' using errcode = '22023';
    end if;
    op_id := (body ->> 'op')::uuid;
    select o.rev into done_rev from public.sync_extra_ops o where o.owner = expected_owner and o.op_id = (body ->> 'op')::uuid;
    if found then
      results := results || jsonb_build_object('op', op_id, 'status', 'applied', 'rev', done_rev);
      continue;
    end if;

    base := (body ->> 'base')::bigint;
    select * into existing from public.sync_extra_records r where r.owner = expected_owner and r.kind = body ->> 'kind' and r.id = body ->> 'id';
    if (not found and base is null) or (found and existing.rev = base) then
      next_rev := next_rev + 1;
      insert into public.sync_extra_records (owner, kind, id, rev, data)
      values (expected_owner, body ->> 'kind', body ->> 'id', next_rev, nullif(body -> 'data', 'null'::jsonb))
      on conflict (owner, kind, id) do update set rev = excluded.rev, data = excluded.data;
      insert into public.sync_extra_ops (owner, op_id, rev) values (expected_owner, op_id, next_rev);
      results := results || jsonb_build_object('op', op_id, 'status', 'applied', 'rev', next_rev);
    else
      results := results || jsonb_build_object('op', op_id, 'status', 'conflict', 'rev', existing.rev, 'data', existing.data);
    end if;
  end loop;
  update public.sync_extra_owners set rev = next_rev where owner = expected_owner;
  delete from public.sync_extra_ops where owner = expected_owner and created_at < now() - interval '30 days';
  return results;
end;
$$;

revoke all on function public.sync_extra_available(uuid), public.sync_extra_require_access(uuid),
  public.sync_extra_day(jsonb), public.sync_extra_valid(text, text, jsonb), public.sync_extra_counts(uuid),
  public.sync_extra_pull(uuid, bigint, integer), public.sync_extra_push(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sync_extra_available(uuid), public.sync_extra_counts(uuid),
  public.sync_extra_pull(uuid, bigint, integer), public.sync_extra_push(uuid, jsonb) to authenticated;
