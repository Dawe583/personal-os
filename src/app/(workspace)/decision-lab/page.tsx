import type { Metadata } from "next";
import { Suspense } from "react";
import { DecisionLabView } from "@/features/decision-lab/DecisionLabView";

export const metadata: Metadata = { title: "Laboratoř rozhodnutí · Decision Lab" };

export default function Page() {
  return <Suspense><DecisionLabView /></Suspense>;
}
