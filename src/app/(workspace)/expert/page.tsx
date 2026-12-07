import type { Metadata } from "next";
import { ExpertView } from "@/features/expert/ExpertView";

export const metadata: Metadata = { title: "Expert" };

export default function Page() {
  return <ExpertView />;
}
