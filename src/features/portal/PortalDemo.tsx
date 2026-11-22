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
    { id: "homepage", title: "Homepage build", description: "Responsive layout and the shared component library.", status: "in_progress", due_on: "2026-11-25" },
    { id: "launch", title: "Launch checklist", description: "Accessibility, analytics, and final sign-off.", status: "planned", due_on: "2026-12-02" },
  ],
  files: [{ id: "brief", filename: "Sample project brief.txt", object_key: "sample" }],
};

export function PortalDemo() {
  return <PortalLayout identity={demo.client.name} color={demo.client.brand_color} demo>
    <PortalDashboard data={demo} download={async () => new Blob(["Website relaunch — sample project brief\n\nGoal: Make the homepage easier to navigate.\nMilestones: Brief, homepage build, and launch checklist.\n"], { type: "text/plain" })} />
  </PortalLayout>;
}
