begin;

create table public.portal_report_publishers (
  user_id uuid not null,
  client_id uuid not null,
  primary key (user_id, client_id),
  foreign key (user_id, client_id) references public.portal_memberships (user_id, client_id) on delete cascade
);

create table public.portal_weekly_reports (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.portal_clients(id) on delete cascade,
  week_of date not null check (
    week_of between date '0001-01-01' and date '9999-12-31' and extract(isodow from week_of) = 1
  ),
  title text not null check (length(title) <= 200 and title ~ '[^[:space:]]'),
  body text not null check (length(body) <= 4000 and body ~ '[^[:space:]]'),
  published_at timestamptz not null default now(),
  published_by uuid default auth.uid() references auth.users(id) on delete set null,
  unique (client_id, week_of)
);

alter table public.portal_report_publishers enable row level security;
alter table public.portal_weekly_reports enable row level security;

revoke all on public.portal_report_publishers, public.portal_weekly_reports from public, anon, authenticated;
grant select on public.portal_report_publishers to authenticated;
grant select (id, client_id, week_of, title, body, published_at) on public.portal_weekly_reports to authenticated;
grant insert (client_id, week_of, title, body) on public.portal_weekly_reports to authenticated;
grant all on public.portal_report_publishers, public.portal_weekly_reports to service_role;

create policy portal_own_publisher_access on public.portal_report_publishers for select to authenticated
  using (user_id = (select auth.uid()));

create policy portal_member_reports on public.portal_weekly_reports for select to authenticated
  using (client_id in (select client_id from public.portal_memberships where user_id = (select auth.uid())));

create policy portal_publish_report on public.portal_weekly_reports for insert to authenticated
  with check (
    published_by = (select auth.uid())
    and client_id in (select client_id from public.portal_report_publishers where user_id = (select auth.uid()))
  );

commit;
