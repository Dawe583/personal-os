-- Optional device sync for projects, tasks and notes.
-- Every row belongs to one signed-in user. Clients read their own rows directly (row-level security)
-- and write only through sync_push, which decides concurrency by server revision, never by device clocks.

create table public.sync_owners (
  owner uuid primary key references auth.users (id) on delete cascade,
  rev bigint not null default 0
);

create table public.sync_records (
  owner uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('project', 'task', 'note')),
  id text not null check (char_length(id) between 1 and 100),
  rev bigint not null,
  -- null marks a deletion, kept so an old device cannot bring the record back.
  data jsonb check (data is null or (jsonb_typeof(data) = 'object' and pg_column_size(data) <= 262144)),
  updated_at timestamptz not null default now(),
  primary key (owner, kind, id)
);

create index sync_records_owner_rev on public.sync_records (owner, rev);

-- Applied operations, so a retry after a lost response returns the first answer instead of writing twice.
create table public.sync_ops (
  owner uuid not null references auth.users (id) on delete cascade,
  op_id uuid not null,
  rev bigint not null,
  created_at timestamptz not null default now(),
  primary key (owner, op_id)
);

alter table public.sync_owners enable row level security;
alter table public.sync_records enable row level security;
alter table public.sync_ops enable row level security;

create policy "Read own sync records" on public.sync_records for select to authenticated using ((select auth.uid()) = owner);

revoke all on public.sync_owners, public.sync_records, public.sync_ops from anon, authenticated;
grant select on public.sync_records to authenticated;

-- ops: [{ "op": uuid, "kind": text, "id": text, "base": bigint | null, "data": object | null }]
-- Returns one result per op, in order: { "op", "status": "applied", "rev" } or
-- { "op", "status": "conflict", "rev", "data" } with the server's existing copy.
create or replace function public.sync_push(ops jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  op jsonb;
  this_op uuid;
  existing public.sync_records%rowtype;
  next_rev bigint;
  base bigint;
  results jsonb := '[]'::jsonb;
  done_rev bigint;
begin
  if me is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if jsonb_typeof(ops) <> 'array' or jsonb_array_length(ops) > 200 then
    raise exception 'ops must be an array of at most 200 operations' using errcode = '22023';
  end if;

  insert into public.sync_owners (owner) values (me) on conflict (owner) do nothing;
  -- One push per account at a time, so revisions become visible in the order they were assigned.
  select rev into next_rev from public.sync_owners where owner = me for update;

  for op in select * from jsonb_array_elements(ops) loop
    this_op := (op ->> 'op')::uuid;
    if op ->> 'kind' not in ('project', 'task', 'note') or coalesce(op ->> 'id', '') = '' then
      raise exception 'invalid operation' using errcode = '22023';
    end if;
    if op -> 'data' is not null and jsonb_typeof(op -> 'data') not in ('object', 'null') then
      raise exception 'invalid operation data' using errcode = '22023';
    end if;

    select o.rev into done_rev from public.sync_ops o where o.owner = me and o.op_id = this_op;
    if found then
      results := results || jsonb_build_object('op', this_op, 'status', 'applied', 'rev', done_rev);
      continue;
    end if;

    base := nullif(op ->> 'base', '')::bigint;
    select * into existing from public.sync_records r where r.owner = me and r.kind = op ->> 'kind' and r.id = op ->> 'id';
    if (not found and base is null) or (found and existing.rev = base) then
      next_rev := next_rev + 1;
      insert into public.sync_records as r (owner, kind, id, rev, data, updated_at)
      values (me, op ->> 'kind', op ->> 'id', next_rev, nullif(op -> 'data', 'null'::jsonb), now())
      on conflict (owner, kind, id) do update set rev = excluded.rev, data = excluded.data, updated_at = excluded.updated_at;
      insert into public.sync_ops (owner, op_id, rev) values (me, this_op, next_rev);
      results := results || jsonb_build_object('op', this_op, 'status', 'applied', 'rev', next_rev);
    else
      results := results || jsonb_build_object(
        'op', this_op, 'status', 'conflict',
        'rev', case when found then existing.rev end,
        'data', case when found then existing.data end
      );
    end if;
  end loop;

  update public.sync_owners set rev = next_rev where owner = me;
  delete from public.sync_ops where owner = me and created_at < now() - interval '30 days';
  return results;
end;
$$;

revoke all on function public.sync_push(jsonb) from public, anon;
grant execute on function public.sync_push(jsonb) to authenticated;
