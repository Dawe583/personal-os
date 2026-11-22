import type { Metadata } from "next";
import { OmpView } from "@/features/omp/OmpView";

export const metadata: Metadata = { title: "OMP collab" };

export default function Page() {
  return <OmpView />;
}
