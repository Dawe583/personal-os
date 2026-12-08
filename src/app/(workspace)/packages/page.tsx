import type { Metadata } from "next";
import { Suspense } from "react";
import { PackagesView } from "@/features/packages/PackagesView";

export const metadata: Metadata = { title: "Packages" };

export default function Page() {
  return <Suspense><PackagesView /></Suspense>;
}
