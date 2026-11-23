import type { Metadata } from "next";
import { Suspense } from "react";
import { TimeView } from "@/features/time/TimeView";

export const metadata: Metadata = { title: "Time" };

export default function Page() {
  return <Suspense><TimeView /></Suspense>;
}
