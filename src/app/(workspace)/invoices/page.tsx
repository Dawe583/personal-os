import type { Metadata } from "next";
import { InvoicesView } from "@/features/invoices/InvoicesView";

export const metadata: Metadata = { title: "Invoices" };

export default function Page() {
  return <InvoicesView />;
}
