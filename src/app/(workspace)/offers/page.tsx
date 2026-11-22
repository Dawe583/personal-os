import type { Metadata } from "next";
import { Suspense } from "react";
import { OffersView } from "@/features/offers/OffersView";

export const metadata: Metadata = { title: "Quotes" };

export default function Page() {
  return <Suspense><OffersView /></Suspense>;
}
