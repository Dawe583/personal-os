"use client";

import type { PortalDashboardData } from "./data";
import { PortalDashboard, PortalLayout } from "./PortalView";

const demo: PortalDashboardData = {
  client: {
    id: "sample", slug: "demo", name: "Northstar Studio", brand_color: "#405bdc", project_title: "Website relaunch",
    status: "on_track", summary: "The new homepage is in production. Next up: implement the approved designs, then check accessibility before launch.",
    updated_at: "2026-11-18T12:00:00Z",
  },
  deliverables: [
    { id: "brief", title: "Project brief", description: "Scope, goals, and the launch plan.", status: "delivered", due_on: "2026-11-11" },
    { id: "art", title: "Launch artwork", description: "Draft illustrations for the homepage and announcement.", status: "delivered", due_on: "2026-11-18" },
    { id: "homepage", title: "Homepage build", description: "Responsive layout and the shared component library.", status: "in_progress", due_on: "2026-11-25" },
    { id: "launch", title: "Launch checklist", description: "Accessibility, analytics, and final sign-off.", status: "planned", due_on: "2026-12-02" },
  ],
  files: [{ id: "brief", filename: "Sample project brief.txt", object_key: "sample" }],
  approvals: {
    canReview: true,
    requests: [{ deliverable_id: "brief", review_by: "2026-11-24" }, { deliverable_id: "art", review_by: "2026-11-25" }],
    decisions: [],
  },
  reports: [
    { id: "week-16", week_of: "2026-11-16", title: "Homepage build is underway",
      body: "Completed: Approved the homepage layouts and handed off the project brief.\n\nIn progress: Building the responsive homepage.\n\nNext: Check keyboard navigation and mobile layouts before launch." },
    { id: "week-09", week_of: "2026-11-09", title: "Scope and launch goals agreed",
      body: "Completed: Finalized project scope and launch goals.\n\nNext: Share the first homepage layouts for review." },
  ],
};

export function PortalDemo() {
  return <PortalLayout identity={demo.client.name} color={demo.client.brand_color} demo>
    <PortalDashboard data={demo}
      download={async () => new Blob(["Website relaunch — sample project brief\n\nGoal: Make the homepage easier to navigate.\nMilestones: Brief, homepage build, and launch checklist.\n"], { type: "text/plain" })}
      submitApproval={async (deliverableId, input) => ({ ...input, deliverable_id: deliverableId, decided_at: new Date().toISOString() })} />
  </PortalLayout>;
}
