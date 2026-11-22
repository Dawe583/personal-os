-- Run on a disposable Supabase database with the agency portal and approvals migrations applied.
begin;

insert into auth.users (id) values
  ('10000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002'),
  ('10000000-0000-4000-8000-000000000003'),
  ('10000000-0000-4000-8000-000000000004');

insert into public.portal_clients (id, slug, name, project_title) values
  ('20000000-0000-4000-8000-000000000001', 'approval-studio', 'Test Studio', 'Website'),
  ('20000000-0000-4000-8000-000000000002', 'approval-press', 'Test Press', 'Book');

insert into public.portal_memberships values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002');
insert into public.portal_approval_reviewers values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000002');

insert into public.portal_deliverables (id, client_id, title, status) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'Homepage', 'delivered'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'Images', 'delivered'),
  ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000001', 'Copy', 'delivered'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001', 'Prototype', 'in_progress'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', 'Jacket', 'delivered');
insert into public.portal_approval_requests (deliverable_id, client_id) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000004', '20000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
begin
  assert (select count(*) from public.portal_approval_requests) = 3;
  assert not exists (select 1 from public.portal_approval_reviewers);
  begin
    insert into public.portal_approval_decisions (deliverable_id, client_id, decision) values
      ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'approved');
    raise exception 'read-only member could approve';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
declare
  target uuid;
begin
  assert (select count(*) from public.portal_approval_reviewers) = 1;
  assert (select count(*) from public.portal_approval_requests where client_id = '20000000-0000-4000-8000-000000000002') = 0;
  foreach target in array array[
    '30000000-0000-4000-8000-000000000003'::uuid,
    '30000000-0000-4000-8000-000000000004'::uuid,
    '30000000-0000-4000-8000-000000000005'::uuid
  ] loop
    begin
      insert into public.portal_approval_decisions (deliverable_id, client_id, decision) values
        (target, '20000000-0000-4000-8000-000000000001', 'approved');
      raise exception 'could approve unrequested, unfinished, or foreign deliverable';
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    insert into public.portal_approval_decisions (deliverable_id, client_id, decision) values
      ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', 'approved');
    raise exception 'could approve in another tenant';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.portal_approval_decisions (deliverable_id, client_id, decision, feedback) values
      ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'changes_requested', E' \n\t ');
    raise exception 'blank feedback was accepted';
  exception when check_violation then null;
  end;
end;
$$;

insert into public.portal_approval_decisions (deliverable_id, client_id, decision, feedback) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'approved', ''),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'changes_requested', 'Use the lighter images.');

do $$
begin
  begin
    insert into public.portal_approval_decisions (deliverable_id, client_id, decision) values
      ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 'approved');
    raise exception 'could overwrite a decision';
  exception when unique_violation then null;
  end;
  assert not has_table_privilege('authenticated', 'public.portal_approval_decisions', 'UPDATE, DELETE');
  assert not has_table_privilege('authenticated', 'public.portal_approval_requests', 'INSERT, UPDATE, DELETE');
  assert not has_table_privilege('authenticated', 'public.portal_approval_reviewers', 'INSERT, UPDATE, DELETE');
  assert not has_column_privilege('authenticated', 'public.portal_approval_decisions', 'decided_by', 'SELECT, INSERT');
  assert not has_column_privilege('authenticated', 'public.portal_approval_decisions', 'decided_at', 'INSERT');
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000002', true);
do $$
begin
  assert (select count(*) from public.portal_approval_decisions where decision = 'approved' and decided_at is not null) = 1;
  assert (select feedback from public.portal_approval_decisions where decision = 'changes_requested') = 'Use the lighter images.';
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000003', true);
do $$
begin
  assert (select count(*) from public.portal_approval_requests) = 1;
  assert not exists (select decision from public.portal_approval_decisions);
end;
$$;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000004', true);
do $$
begin
  assert not exists (select 1 from public.portal_approval_requests);
  assert not exists (select decision from public.portal_approval_decisions);
end;
$$;

reset role;
do $$
begin
  assert not has_table_privilege('anon', 'public.portal_approval_requests', 'SELECT');
  assert not has_column_privilege('anon', 'public.portal_approval_decisions', 'feedback', 'SELECT, INSERT');
  assert (select count(*) from public.portal_approval_decisions where decided_by = '10000000-0000-4000-8000-000000000001') = 2;
end;
$$;
delete from public.portal_memberships
  where user_id = '10000000-0000-4000-8000-000000000001' and client_id = '20000000-0000-4000-8000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
do $$
begin
  assert not exists (select 1 from public.portal_approval_reviewers);
  assert not exists (select decision from public.portal_approval_decisions);
end;
$$;

rollback;
