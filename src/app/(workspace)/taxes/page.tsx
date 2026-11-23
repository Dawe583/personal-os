import type { Metadata } from "next";
import { Suspense } from "react";
import { TaxesView } from "@/features/taxes/TaxesView";

export const metadata: Metadata = { title: "Taxes" };
// AppShell intentionally waits for local IndexedDB hydration before rendering
// children. Server-side instant-navigation simulation cannot render this page.
export const instant = false;
export default function Page() { return <Suspense><TaxesView /></Suspense>; }
