import type { Metadata } from "next";
import { Suspense } from "react";
import { UnifiedCalendarView } from "@/features/calendar/UnifiedCalendarView";

export const metadata: Metadata = { title: "Calendar" };

export default function CalendarPage() {
  return <Suspense><UnifiedCalendarView /></Suspense>;
}
