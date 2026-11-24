import type { Metadata } from "next";
import { Suspense } from "react";
import { ClientsView } from "@/features/clients/ClientsView";

export const metadata: Metadata = { title: "Clients" };

export default function Page() {
  return <Suspense><ClientsView /></Suspense>;
}
