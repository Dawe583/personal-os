import type { Metadata } from "next";
import { Suspense } from "react";
import { StatusView } from "@/features/status/StatusView";

export const metadata: Metadata = { title: "Project status" };

export default function StatusPage() {
  return (
    <Suspense>
      <StatusView />
    </Suspense>
  );
}
