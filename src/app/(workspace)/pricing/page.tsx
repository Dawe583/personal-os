import type { Metadata } from "next";
import { PricingView } from "@/features/billing/PricingView";

export const metadata: Metadata = { title: "Pricing" };

export default function Page() {
  return <PricingView />;
}
