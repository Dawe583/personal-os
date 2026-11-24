-- End-to-end encrypted records for every module. The browser encrypts each record with a key derived from the
-- user's passphrase; this schema only ever sees an opaque id and ciphertext, so it cannot validate content.
create table public.sync_vault_keys (
  owner uuid primary key references auth.users (id) on delete cascade,
  rev bigint not null,
  -- The account's record key, wrapped by the passphrase in the encrypted backup envelope.
  wrapped jsonb not null check (jsonb_typeof(wrapped) = 'object' and pg_column_size(wrapped) <= 4096)
);

create table public.sync_vault_owners (
  owner uuid primary key references auth.users (id) on delete cascade,
  rev bigint not null default 0
);

create table public.sync_vault_records (
  owner uuid not null references auth.users (id) on delete cascade,
  id text not null check (id ~ '^[A-Za-z0-9_-]{43}$'),
  rev bigint not null,
  data jsonb not null,
  primary key (owner, id)
);
create index sync_vault_records_owner_rev on public.sync_vault_records (owner, rev);

create table public.sync_vault_ops (
  owner uuid not null references auth.users (id) on delete cascade,
  op_id uuid not null,
  rev bigint not null,
  created_at timestamptz not null default now(),
  primary key (owner, op_id)
);

alter table public.sync_vault_keys enable row level security;
alter table public.sync_vault_owners enable row level security;
alter table public.sync_vault_records enable row level security;
alter table public.sync_vault_ops enable row level security;
revoke all on public.sync_vault_keys, public.sync_vault_owners, public.sync_vault_records, public.sync_vault_ops
  from public, anon, authenticated;

create function public.sync_vault_require_access(expected_owner uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is null or auth.uid() is distinct from expected_owner then
    raise exception 'encrypted sync unavailable for this account' using errcode = '42501';
  end if;
end;
$$;

create function public.sync_vault_sealed(payload jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(payload) = 'object'
    and payload - array['v', 'iv', 'ct'] = '{}'::jsonb
    and payload -> 'v' = '1'::jsonb
    and (payload ->> 'iv') ~ '^[A-Za-z0-9+/]{16}$'
    and (payload ->> 'ct') ~ '^[A-Za-z0-9+/]+={0,2}$'
    and octet_length(payload ->> 'ct') <= 393216, false);
$$;

create function public.sync_vault_key(expected_owner uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_vault_require_access(expected_owner);
  return (select jsonb_build_object('rev', rev, 'wrapped', wrapped) from public.sync_vault_keys where owner = expected_owner);
end;
$$;

-- Sets the wrapped key only if nobody changed it since `expected_rev` (null: none yet); returns the new revision or null.
create function public.sync_vault_set_key(expected_owner uuid, expected_rev bigint, wrapped jsonb)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  next_rev bigint;
begin
  perform public.sync_vault_require_access(expected_owner);
  if jsonb_typeof(wrapped) is distinct from 'object' or pg_column_size(wrapped) > 4096 then
    raise exception 'invalid key envelope' using errcode = '22023';
  end if;
  if expected_rev is null then
    insert into public.sync_vault_keys (owner, rev, wrapped) values (expected_owner, 1, wrapped)
    on conflict (owner) do nothing
    returning rev into next_rev;
  else
    update public.sync_vault_keys k set rev = k.rev + 1, wrapped = sync_vault_set_key.wrapped
    where k.owner = expected_owner and k.rev = expected_rev
    returning k.rev into next_rev;
  end if;
  return next_rev;
end;
$$;

create function public.sync_vault_pull(expected_owner uuid, after_rev bigint, page_size integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_vault_require_access(expected_owner);
  if after_rev is null or after_rev < 0 or page_size is null or page_size not between 1 and 500 then
    raise exception 'invalid page' using errcode = '22023';
  end if;
  return (
    select coalesce(jsonb_agg(to_jsonb(r) order by r.rev), '[]'::jsonb)
    from (
      select id, rev, data from public.sync_vault_records
      where owner = expected_owner and rev > after_rev
      order by rev limit page_size
    ) r
  );
end;
$$;

create function public.sync_vault_push(expected_owner uuid, ops jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  body jsonb;
  op_id uuid;
  existing public.sync_vault_records%rowtype;
  next_rev bigint;
  base bigint;
  results jsonb := '[]'::jsonb;
  done_rev bigint;
  stored bigint;
begin
  perform public.sync_vault_require_access(expected_owner);
  if jsonb_typeof(ops) is distinct from 'array' or jsonb_array_length(ops) > 100 then
    raise exception 'ops must be an array of at most 100 operations' using errcode = '22023';
  end if;
  insert into public.sync_vault_owners (owner) values (expected_owner) on conflict (owner) do nothing;
  select rev into next_rev from public.sync_vault_owners where owner = expected_owner for update;
  -- Records (tombstones included) per account are capped, so one account cannot grow shared storage without bound.
  select count(*) into stored from public.sync_vault_records where owner = expected_owner;

  for body in select * from jsonb_array_elements(ops) loop
    if jsonb_typeof(body -> 'op') is distinct from 'string'
      or jsonb_typeof(body -> 'id') is distinct from 'string'
      or (body ->> 'id') !~ '^[A-Za-z0-9_-]{43}$'
      or coalesce(jsonb_typeof(body -> 'base'), '') not in ('number', 'null')
      or (body ->> 'base')::bigint < 0
      or not public.sync_vault_sealed(body -> 'data') then
      raise exception 'invalid operation' using errcode = '22023';
    end if;
    op_id := (body ->> 'op')::uuid;
    select o.rev into done_rev from public.sync_vault_ops o where o.owner = expected_owner and o.op_id = (body ->> 'op')::uuid;
    if found then
      results := results || jsonb_build_object('op', op_id, 'status', 'applied', 'rev', done_rev);
      continue;
    end if;

    base := (body ->> 'base')::bigint;
    select * into existing from public.sync_vault_records r where r.owner = expected_owner and r.id = body ->> 'id';
    if (not found and base is null) or (found and existing.rev = base) then
      if not found then
        if stored >= 50000 then
          raise exception 'encrypted sync is full' using errcode = '54000';
        end if;
        stored := stored + 1;
      end if;
      next_rev := next_rev + 1;
      insert into public.sync_vault_records (owner, id, rev, data)
      values (expected_owner, body ->> 'id', next_rev, body -> 'data')
      on conflict (owner, id) do update set rev = excluded.rev, data = excluded.data;
      insert into public.sync_vault_ops (owner, op_id, rev) values (expected_owner, op_id, next_rev);
      results := results || jsonb_build_object('op', op_id, 'status', 'applied', 'rev', next_rev);
    elsif not found then
      results := results || jsonb_build_object('op', op_id, 'status', 'conflict', 'rev', null, 'data', null);
    else
      results := results || jsonb_build_object('op', op_id, 'status', 'conflict', 'rev', existing.rev, 'data', existing.data);
    end if;
  end loop;
  update public.sync_vault_owners set rev = next_rev where owner = expected_owner;
  delete from public.sync_vault_ops where owner = expected_owner and created_at < now() - interval '30 days';
  return results;
end;
$$;

revoke all on function public.sync_vault_require_access(uuid), public.sync_vault_sealed(jsonb), public.sync_vault_key(uuid),
  public.sync_vault_set_key(uuid, bigint, jsonb), public.sync_vault_pull(uuid, bigint, integer),
  public.sync_vault_push(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sync_vault_key(uuid), public.sync_vault_set_key(uuid, bigint, jsonb),
  public.sync_vault_pull(uuid, bigint, integer), public.sync_vault_push(uuid, jsonb) to authenticated;
