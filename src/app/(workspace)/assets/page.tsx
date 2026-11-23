import type { Metadata } from "next";
import { Suspense } from "react";
import { AssetsView } from "@/features/assets/AssetsView";

export const metadata: Metadata = { title: "Assets" };

export default function Page() {
  return <Suspense><AssetsView /></Suspense>;
}
