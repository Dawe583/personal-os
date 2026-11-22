import type { Metadata } from "next";
import { Suspense } from "react";
import { LaunchesView } from "@/features/launches/LaunchesView";

export const metadata: Metadata = { title: "Launch & handover" };

export default function Page() {
  return <Suspense><LaunchesView /></Suspense>;
}
