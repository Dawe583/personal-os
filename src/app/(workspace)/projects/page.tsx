import type { Metadata } from "next";
import { MissionControlView } from "@/features/projects/MissionControlView";

export const metadata: Metadata = { title: "Projects" };

export default function ProjectsPage() {
  return <MissionControlView />;
}
