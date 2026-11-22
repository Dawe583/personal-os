import type { Metadata } from "next";
import { HabitsView } from "@/features/habits/HabitsView";

export const metadata: Metadata = { title: "Habits & Goals" };

export default function Page() {
  return <HabitsView />;
}
