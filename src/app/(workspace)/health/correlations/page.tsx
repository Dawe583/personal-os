import type { Metadata } from "next";
import { CorrelationsView } from "@/features/health/CorrelationsView";

export const metadata: Metadata = { title: "Correlations" };

export default function Page() {
  return <CorrelationsView />;
}
