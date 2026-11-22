import type { Metadata } from "next";
import { Suspense } from "react";
import { JobsView } from "@/features/jobs/JobsView";

export const metadata: Metadata = { title: "Jobs" };

export default function Page() {
  return <Suspense><JobsView /></Suspense>;
}
