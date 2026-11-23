import type { Metadata } from "next";
import { Suspense } from "react";
import { MeetingsView } from "@/features/meet/MeetingsView";

export const metadata: Metadata = { title: "Meetings" };

export default function MeetPage() {
  return <Suspense><MeetingsView /></Suspense>;
}
