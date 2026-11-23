import type { Metadata } from "next";
import { Suspense } from "react";
import { ExpensesView } from "@/features/expenses/ExpensesView";

export const metadata: Metadata = { title: "Expenses" };

export default function Page() {
  return <Suspense><ExpensesView /></Suspense>;
}
