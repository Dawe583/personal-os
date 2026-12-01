# PWA release checklist

Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. Install the browser with `npx playwright install chromium` and run `npm run test:e2e` against that build. Check a deployment over HTTPS, using disposable data and a backup file without personal information.

For 1.0.1, verify the production commit and test a published booking page from clean browsers before tagging. Confirm that one overlapping request succeeds, the other cannot take the slot, the first request appears only in the host's account, and pausing removes public availability.

The version tag is not a paid Studio launch. Before onboarding real customer data, verify email sign-in and backup recovery on a second device; local attachments still need a separate backup. Before enabling paid Studio access, verify invited sign-in, file isolation and membership revocation with two disposable client tenants.

On a physical iPhone, run the same checks first in Safari and then in the PWA installed with **Share → Add to Home Screen**. Record the iOS version, device, release and any failures.

- Load Tasks, Notes and Settings online. Turn on airplane mode, edit a note, close and reopen the tab or PWA, and verify both the text and navigation between those routes.
- Create a daily task, complete it, then tap **Undo**. Verify there is one task due today and no extra occurrence.
- Open a note and Quick Capture with the keyboard visible. Verify the current field and primary button stay reachable, the dock does not cover inputs, and dismissing the keyboard leaves the page in place.
- Open and close the restore confirmation sheet; check that its actions remain reachable with small text and with larger Dynamic Type.
- Export a disposable backup, restore it, reload and check the workspace, Finance positions and Focus history. Check that **Clear workspace** leaves Finance and Focus alone.
- After deploying a second release, reopen the app online, give it time to download the update, close all Personal OS tabs and the PWA, then reopen. Verify the new version also opens offline.
