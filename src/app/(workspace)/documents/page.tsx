import type { Metadata } from "next";
import { Suspense } from "react";
import { DocumentsView } from "@/features/documents/DocumentsView";

export const metadata: Metadata = { title: "Documents" };

export default function Page() {
  return <Suspense><DocumentsView /></Suspense>;
}
