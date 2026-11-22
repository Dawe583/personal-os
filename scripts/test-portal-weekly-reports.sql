-- Run on a disposable Supabase database after applying both portal migrations.
begin;

insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000004');

insert into public.portal_clients (id, slug, name, project_title) values
  ('20000000-0000-4000-8000-000000000001', 'report-studio', 'Report Studio', 'Website relaunch'),
  ('20000000-0000-4000-8000-000000000002', 'report-publisher', 'Report Publisher', 'Book launch');

insert into public.portal_memberships values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002');
insert into public.portal_report_publishers (user_id, client_id) values
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001');

insert into public.portal_weekly_reports (client_id, week_of, title, body) values
  ('20000000-0000-4000-8000-000000000002', '2026-11-16', 'Publisher week', 'Proof is ready.');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
insert into public.portal_weekly_reports (client_id, week_of, title, body) values
  ('20000000-0000-4000-8000-000000000001', '2026-11-16', 'Studio week', 'Design is ready.');
do $$
begin
  assert (select count(*) from public.portal_report_publishers) = 1;
  begin
    insert into public.portal_weekly_reports (client_id, week_of, title, body) values
      ('20000000-0000-4000-8000-000000000002', '2026-11-23', 'Other client', 'Not permitted');
    raise exception 'publisher could write to another client';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.portal_weekly_reports (client_id, week_of, title, body) values
      ('20000000-0000-4000-8000-000000000001', '2026-11-16', 'Duplicate', 'Not permitted');
    raise exception 'publisher could duplicate a weekly report';
  exception when unique_violation then null;
  end;
  assert not has_column_privilege('authenticated', 'public.portal_weekly_reports', 'published_by', 'SELECT');
  assert not has_column_privilege('authenticated', 'public.portal_weekly_reports', 'published_at', 'INSERT');
  assert not has_table_privilege('authenticated', 'public.portal_weekly_reports', 'UPDATE, DELETE');
  assert not has_table_privilege('authenticated', 'public.portal_report_publishers', 'INSERT');
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
begin
  assert (select array_agg(title) from public.portal_weekly_reports) = array['Studio week'];
  assert not exists (select 1 from public.portal_report_publishers);
  begin
    insert into public.portal_weekly_reports (client_id, week_of, title, body) values
      ('20000000-0000-4000-8000-000000000001', '2026-11-23', 'Client edit', 'Not permitted');
    raise exception 'regular client could publish a report';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
do $$
begin
  assert (select array_agg(title) from public.portal_weekly_reports) = array['Publisher week'];
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
do $$
begin
  assert not exists (select 1 from public.portal_weekly_reports);
end;
$$;

reset role;
do $$
begin
  assert not has_column_privilege('anon', 'public.portal_weekly_reports', 'body', 'SELECT');
  assert (select published_by from public.portal_weekly_reports where title = 'Studio week')
    = '10000000-0000-4000-8000-000000000002';
end;
$$;

delete from public.portal_memberships
  where user_id = '10000000-0000-4000-8000-000000000002' and client_id = '20000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
begin
  assert not exists (select 1 from public.portal_report_publishers);
  assert (select array_agg(title) from public.portal_weekly_reports) = array['Publisher week'];
end;
$$;

rollback;
