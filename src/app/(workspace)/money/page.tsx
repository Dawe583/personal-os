import type { Metadata } from "next";
import { MoneyHomeView } from "@/features/money/MoneyHomeView";

export const metadata: Metadata = { title: "Money" };

export default function MoneyPage() {
  return <MoneyHomeView />;
}
