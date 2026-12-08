create table public.billing_accounts (
  user_id uuid primary key references auth.users on delete cascade,
  stripe_customer_id text not null unique,
  stripe_subscription_id text unique,
  status text,
  price_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);

alter table public.billing_accounts enable row level security;
revoke all on public.billing_accounts from public, anon;
revoke insert, update, delete on public.billing_accounts from authenticated;
grant select on public.billing_accounts to authenticated;

create policy billing_accounts_select_own on public.billing_accounts
for select to authenticated using (auth.uid() = user_id);

-- First-party conversion lifecycle, intentionally minimal: no payload, card, email or money amounts.
create table public.billing_events (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users on delete cascade,
  event text not null,
  created_at timestamptz not null default clock_timestamp()
);

alter table public.billing_events enable row level security;
revoke all on public.billing_events from public, anon, authenticated;
