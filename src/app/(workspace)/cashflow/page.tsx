import type { Metadata } from "next";
import { CashflowView } from "@/features/cashflow/CashflowView";

export const metadata: Metadata = { title: "Cashflow" };
// AppShell intentionally waits for local IndexedDB hydration before rendering
// children. Server-side instant-navigation simulation cannot render this page.
export const instant = false;
export default function Page() { return <CashflowView />; }
