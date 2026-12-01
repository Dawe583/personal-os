import type { Metadata } from "next";
import { Suspense } from "react";
import { InvoicesView } from "@/features/invoices/InvoicesView";

export const metadata: Metadata = { title: "Invoices" };
export const instant = false;

export default function Page() {
  return <Suspense><InvoicesView /></Suspense>;
}
