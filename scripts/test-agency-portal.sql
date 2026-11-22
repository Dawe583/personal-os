-- Run on a disposable Supabase database: psql -v ON_ERROR_STOP=1 -f scripts/test-agency-portal.sql
begin;

insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003');

insert into public.portal_clients (id, slug, name, project_title) values
  ('20000000-0000-4000-8000-000000000001', 'test-studio', 'Test Studio', 'Website relaunch'),
  ('20000000-0000-4000-8000-000000000002', 'test-publisher', 'Test Publisher', 'Book launch');
insert into public.portal_memberships values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002');
insert into public.portal_deliverables (client_id, title) values
  ('20000000-0000-4000-8000-000000000001', 'Design'),
  ('20000000-0000-4000-8000-000000000002', 'Proof');
insert into public.portal_files (id, client_id, filename) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'design.pdf'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'proof.pdf');

insert into storage.objects (bucket_id, name)
  select 'agency-portal', object_key from public.portal_files where filename in ('design.pdf', 'proof.pdf') and client_id in (
    '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000002'
  );
insert into storage.objects (bucket_id, name)
  values ('agency-portal', '20000000-0000-4000-8000-000000000001/unpublished');

-- Even a broad permissive policy elsewhere must not grant access to portal objects.
create policy test_agency_portal_broad on storage.objects for all to authenticated, anon using (true) with check (true);
grant select, insert, update, delete on storage.objects to anon, authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
begin
  assert (select array_agg(slug) from public.portal_clients) = array['test-studio'];
  assert (select count(*) from public.portal_memberships) = 1;
  assert (select array_agg(title) from public.portal_deliverables) = array['Design'];
  assert (select array_agg(filename) from public.portal_files) = array['design.pdf'];
  assert (select array_agg(name) from storage.objects where bucket_id = 'agency-portal')
    = array['20000000-0000-4000-8000-000000000001/30000000-0000-4000-8000-000000000001'];
  assert not exists (select 1 from public.portal_clients where slug = 'test-publisher');
  assert not has_table_privilege('authenticated', 'public.portal_memberships', 'INSERT');
  delete from storage.objects where bucket_id = 'agency-portal';
  assert not found, 'member could delete portal files';
  update storage.objects set name = 'renamed' where bucket_id = 'agency-portal';
  assert not found, 'member could update portal files';
  begin
    insert into storage.objects (bucket_id, name) values ('agency-portal', 'unauthorized-upload');
    raise exception 'member could upload a portal file';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
begin
  assert (select array_agg(slug) from public.portal_clients) = array['test-publisher'];
  assert (select array_agg(title) from public.portal_deliverables) = array['Proof'];
  assert (select array_agg(filename) from public.portal_files) = array['proof.pdf'];
  assert (select array_agg(name) from storage.objects where bucket_id = 'agency-portal')
    = array['20000000-0000-4000-8000-000000000002/30000000-0000-4000-8000-000000000002'];
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
do $$
begin
  assert not exists (select 1 from public.portal_clients);
  assert not exists (select 1 from public.portal_deliverables);
  assert not exists (select 1 from public.portal_files);
  assert not exists (select 1 from storage.objects where bucket_id = 'agency-portal');
end;
$$;

reset role;
set local role anon;
do $$
begin
  assert not has_table_privilege('anon', 'public.portal_clients', 'SELECT');
  assert not exists (select 1 from storage.objects where bucket_id = 'agency-portal');
end;
$$;

reset role;
do $$
begin
  assert not (select public from storage.buckets where id = 'agency-portal');
end;
$$;

rollback;
