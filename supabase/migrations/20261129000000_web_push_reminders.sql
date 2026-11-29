-- Per-device delivery preferences and opt-in reminder digests for the closed-app pilot.
-- A digest holds three counts for one local day and no titles, amounts or health data.
alter table public.web_push_subscriptions
  add column quiet_start time,
  add column quiet_end time,
  add column private_payload boolean not null default true,
  add column tested_at timestamptz,
  add constraint web_push_quiet_pair check ((quiet_start is null and quiet_end is null)
    or (quiet_start is not null and quiet_end is not null and quiet_start <> quiet_end));

-- Keyed by device so that unsubscribing or switching a device to private drops its counts.
create table public.web_push_digests (
  endpoint text not null references public.web_push_subscriptions(endpoint) on delete cascade,
  day date not null,
  tasks smallint not null check (tasks between 0 and 999),
  habits smallint not null check (habits between 0 and 999),
  meetings smallint not null check (meetings between 0 and 999),
  updated_at timestamptz not null default now(),
  primary key (endpoint, day)
);

alter table public.web_push_digests enable row level security;
revoke all on public.web_push_digests from public, anon, authenticated;
grant select, insert, update, delete on public.web_push_digests to service_role;
