import type { Metadata } from "next";
import { MarketCalendarView } from "@/features/marketCalendar/MarketCalendarView";

export const metadata: Metadata = { title: "Market calendar" };

export default function Page() {
  return <MarketCalendarView />;
}
