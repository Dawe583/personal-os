# Agency Client Portal

The portal is a separate, online-only surface. Use a dedicated Supabase project for it; do not reuse the Personal OS sync project. Clients cannot administer the portal, upload files, or access other clients' data.

Open `/portal/demo` to try the portal with sample data, without signing in. To enable private portals, set `PORTAL_SUPABASE_URL` and `PORTAL_SUPABASE_PUBLISHABLE_KEY` on the deployment. Use the publishable key, never the service role or a secret key. Clients can sign in at `/portal` or use their direct `/portal/<slug>` link; the link itself does not grant access.

## Provision a client

1. Apply the repository's `*_agency_portal.sql` migration to the portal project. Keep its `agency-portal` Storage bucket private.
2. Create or invite an account under Supabase Authentication → Users. Disable public sign-ups for the dedicated project. Set up email delivery and put `{{ .Token }}` in the Magic Link email template so invited users can enter the code in the portal.
3. As a trusted database operator, insert a `portal_clients` row and grant the Auth user's UUID access with `insert into portal_memberships (user_id, client_id) values (..., ...)`. Use a lowercase slug, a client name, a project title, and an optional hex brand color. Add rows to `portal_deliverables` for that client's milestones and set their project status and summary on `portal_clients`.
4. For a file, generate its UUID, upload the file to the private bucket at `<client UUID>/<file UUID>` with cache control set to zero, then add a `portal_files` row with that UUID, the client UUID, and the display filename. The object key is generated from those IDs. An object without matching metadata is not readable by clients.
5. To revoke a client's access, delete its membership row. The policy applies to the next query or authenticated file request; it cannot revoke copies already downloaded. Keep the operator credential out of the app.

## Verify isolation

On an empty local Supabase project with the migration applied, run `psql -v ON_ERROR_STOP=1 "$PORTAL_TEST_DB_URL" -f scripts/test-agency-portal.sql`. It tests both clients, a signed-in user without membership, guest access, and protection against broad permissive Storage policies. Fixtures roll back.

## Send a weekly report

1. Apply the `*_portal_weekly_reports.sql` migration to the portal project. Give the agency operator a normal portal membership and add the same user/client pair to `portal_report_publishers`. Grant this permission to agency operators only. Removing the publisher row prevents future publishing; removing the membership also removes read access.
2. In Personal OS, open **Assistant → Client reports**. Sign in with the invited portal account. Select a local project, a client portal, the start of the week, and the specific tasks and notes suitable for the client.
3. Enter the existing Cloud access token. Generating sends only those sources and the week, project name, and locale to the configured AI provider. Neither the draft nor its sources are saved to the portal. Verify the AI draft, edit it, and select **Publish to {client}** to send the final text to that portal.

Clients see up to 12 recent published reports, and only for their own portal. Publishing does not send an email. There is one report per client and week; normal accounts cannot edit or overwrite published reports. To verify publisher and client isolation, run `psql -v ON_ERROR_STOP=1 "$PORTAL_TEST_DB_URL" -f scripts/test-portal-weekly-reports.sql` on the disposable project after applying the reports migration.

## Review a deliverable

1. Apply the `*_portal_deliverable_approvals.sql` migration to the portal project.
2. As a trusted database operator, give the designated client reviewer a portal membership and add the same user/client pair to `portal_approval_reviewers`. Invite the agency operator as a regular member of that client's portal; do not give agency observers a reviewer grant.
3. For a delivered item, add a row to `portal_approval_requests` with its deliverable ID, client ID, and optional `review_by` date. A reviewer can record one decision per requested deliverable: approved, or changes requested with written feedback. Request a fresh decision on revised work by adding a new deliverable for that revision.
4. The client opens their portal, chooses **Approve** or **Request changes** on the deliverable, and confirms. The agency opens the same portal with its own invited account to see the result and any feedback. Decisions do not send emails. The public demo uses sample deliverables and forgets demo decisions on reload.
5. To verify the boundary, run `psql -v ON_ERROR_STOP=1 "$PORTAL_TEST_DB_URL" -f scripts/test-portal-deliverable-approvals.sql` in the disposable project. The test verifies both decisions, read-only agency access, tenant separation, and revocation.

### Overdue review reminders

The Deliverables section lists pending reviews whose `review_by` date has ended in UTC. A request remains on time through that date; it is overdue on the following UTC day. Only delivered items in the portal currently open appear. Requests without review dates and items with either decision are excluded. Reviewers and read-only agency members see the same list for their own portal; membership and decision permissions are unchanged.

The section updates in the same tab when a reviewer confirms a decision and when the next UTC day starts. Other viewers see the new decision when they reload their portal. It does not send emails, run in the background, or fetch any extra data. Use the public demo or `e2e/portal-approvals.spec.ts` to check the behavior without a database.
