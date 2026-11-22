import type { Metadata } from "next";
import { CashflowView } from "@/features/cashflow/CashflowView";

export const metadata: Metadata = { title: "Cashflow" };
export default function Page() { return <CashflowView />; }
