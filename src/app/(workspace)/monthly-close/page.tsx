import type { Metadata } from "next";
import { Suspense } from "react";
import { MonthlyCloseView } from "@/features/monthly-close/MonthlyCloseView";

export const metadata: Metadata = { title: "Monthly close" };
export const instant = false;

export default function Page() {
  return <Suspense><MonthlyCloseView /></Suspense>;
}
