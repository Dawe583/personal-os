begin;

alter table public.portal_deliverables add unique (client_id, id);

create table public.portal_approval_reviewers (
  user_id uuid not null,
  client_id uuid not null,
  primary key (user_id, client_id),
  foreign key (user_id, client_id) references public.portal_memberships (user_id, client_id) on delete cascade
);

create table public.portal_approval_requests (
  deliverable_id uuid primary key,
  client_id uuid not null,
  requested_at timestamptz not null default now(),
  review_by date check (review_by between date '0001-01-01' and date '9999-12-31'),
  unique (client_id, deliverable_id),
  foreign key (client_id, deliverable_id) references public.portal_deliverables (client_id, id) on delete cascade
);

create table public.portal_approval_decisions (
  deliverable_id uuid primary key,
  client_id uuid not null,
  decision text not null check (decision in ('approved', 'changes_requested')),
  feedback text not null default '' check (length(feedback) <= 1200),
  decided_at timestamptz not null default now(),
  decided_by uuid default auth.uid() references auth.users (id) on delete set null,
  foreign key (client_id, deliverable_id) references public.portal_approval_requests (client_id, deliverable_id) on delete cascade,
  check (
    (decision = 'approved' and feedback = '')
    or (decision = 'changes_requested' and feedback ~ '[^[:space:]]')
  )
);
create index portal_approval_decisions_client on public.portal_approval_decisions (client_id);

alter table public.portal_approval_reviewers enable row level security;
alter table public.portal_approval_requests enable row level security;
alter table public.portal_approval_decisions enable row level security;

revoke all on public.portal_approval_reviewers, public.portal_approval_requests, public.portal_approval_decisions from public, anon, authenticated;
grant select on public.portal_approval_reviewers, public.portal_approval_requests to authenticated;
grant select (deliverable_id, client_id, decision, feedback, decided_at) on public.portal_approval_decisions to authenticated;
grant insert (deliverable_id, client_id, decision, feedback) on public.portal_approval_decisions to authenticated;
grant all on public.portal_approval_reviewers, public.portal_approval_requests, public.portal_approval_decisions to service_role;

create policy portal_own_approval_role on public.portal_approval_reviewers for select to authenticated
  using (user_id = (select auth.uid()));
create policy portal_member_approval_requests on public.portal_approval_requests for select to authenticated
  using (client_id in (select client_id from public.portal_memberships where user_id = (select auth.uid())));
create policy portal_member_approval_decisions on public.portal_approval_decisions for select to authenticated
  using (client_id in (select client_id from public.portal_memberships where user_id = (select auth.uid())));

create policy portal_reviewer_decide on public.portal_approval_decisions for insert to authenticated
  with check (
    decided_by = (select auth.uid())
    and client_id in (select client_id from public.portal_approval_reviewers where user_id = (select auth.uid()))
    and exists (
      select 1 from public.portal_approval_requests r
      join public.portal_deliverables d on d.id = r.deliverable_id and d.client_id = r.client_id
      where r.deliverable_id = portal_approval_decisions.deliverable_id
        and r.client_id = portal_approval_decisions.client_id
        and d.status = 'delivered'
    )
  );

commit;
