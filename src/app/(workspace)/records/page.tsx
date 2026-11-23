import type { Metadata } from "next";
import { Suspense } from "react";
import { RecordsView } from "@/features/records/RecordsView";

export const metadata: Metadata = { title: "Official records" };
// AppShell intentionally waits for local IndexedDB hydration before rendering
// children. Server-side instant-navigation simulation cannot render this page.
export const instant = false;
export default function Page() { return <Suspense><RecordsView /></Suspense>; }
