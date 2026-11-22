-- Bootstrap just the roles/schema needed to test on a disposable, empty PostgreSQL instance.
-- Supabase already provides these in a real project; do not run this fixture there.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema auth;
create table auth.users (id uuid primary key);
