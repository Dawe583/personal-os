import type { Metadata } from "next";
import { Suspense } from "react";
import { ContractsView } from "@/features/contracts/ContractsView";

export const metadata: Metadata = { title: "Contracts" };

export default function ContractsPage() {
  return <Suspense><ContractsView /></Suspense>;
}
