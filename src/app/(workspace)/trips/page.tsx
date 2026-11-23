import type { Metadata } from "next";
import { Suspense } from "react";
import { TripsView } from "@/features/trips/TripsView";

export const metadata: Metadata = { title: "Vehicle logbook" };

export default function TripsPage() {
  return <Suspense><TripsView /></Suspense>;
}
