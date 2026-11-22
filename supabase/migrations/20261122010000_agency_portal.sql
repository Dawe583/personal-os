begin;

create table public.portal_clients (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60 and slug <> 'demo'),
  name text not null check (length(btrim(name)) between 1 and 120),
  brand_color text not null default '#245cbf' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  project_title text not null check (length(btrim(project_title)) between 1 and 160),
  status text not null default 'on_track' check (status in ('on_track', 'needs_attention', 'complete')),
  summary text not null default '' check (length(summary) <= 2400),
  updated_at timestamptz not null default now()
);

create table public.portal_memberships (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id uuid not null references public.portal_clients(id) on delete cascade,
  primary key (user_id, client_id)
);
create index portal_memberships_client on public.portal_memberships (client_id);

create table public.portal_deliverables (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.portal_clients(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 160),
  description text not null default '' check (length(description) <= 1200),
  status text not null default 'planned' check (status in ('planned', 'in_progress', 'delivered')),
  due_on date check (due_on between date '0001-01-01' and date '9999-12-31')
);
create index portal_deliverables_client on public.portal_deliverables (client_id);

create table public.portal_files (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.portal_clients(id) on delete cascade,
  filename text not null check (length(btrim(filename)) between 1 and 200 and filename !~ '[[:cntrl:]/]' and position(chr(92) in filename) = 0),
  object_key text generated always as (client_id::text || '/' || id::text) stored unique
);
create index portal_files_client on public.portal_files (client_id);

alter table public.portal_clients enable row level security;
alter table public.portal_memberships enable row level security;
alter table public.portal_deliverables enable row level security;
alter table public.portal_files enable row level security;

revoke all on public.portal_clients, public.portal_memberships, public.portal_deliverables, public.portal_files from public, anon, authenticated;
grant select on public.portal_clients, public.portal_memberships, public.portal_deliverables, public.portal_files to authenticated;
grant all on public.portal_clients, public.portal_memberships, public.portal_deliverables, public.portal_files to service_role;

create policy portal_own_memberships on public.portal_memberships for select to authenticated
  using (user_id = (select auth.uid()));
create policy portal_member_client on public.portal_clients for select to authenticated
  using (id in (select client_id from public.portal_memberships where user_id = (select auth.uid())));
create policy portal_member_deliverables on public.portal_deliverables for select to authenticated
  using (client_id in (select client_id from public.portal_memberships where user_id = (select auth.uid())));
create policy portal_member_files on public.portal_files for select to authenticated
  using (client_id in (select client_id from public.portal_memberships where user_id = (select auth.uid())));

insert into storage.buckets (id, name, public) values ('agency-portal', 'agency-portal', false)
  on conflict (id) do update set public = false;

create policy portal_allow_reads on storage.objects for select to authenticated
  using (bucket_id = 'agency-portal');
create policy portal_limit_reads on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'agency-portal' or name in (select object_key from public.portal_files));
create policy portal_no_guest_access on storage.objects as restrictive for all to anon
  using (bucket_id <> 'agency-portal') with check (bucket_id <> 'agency-portal');
create policy portal_no_client_upload on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'agency-portal');
create policy portal_no_client_update on storage.objects as restrictive for update to authenticated
  using (bucket_id <> 'agency-portal') with check (bucket_id <> 'agency-portal');
create policy portal_no_client_delete on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'agency-portal');

commit;
