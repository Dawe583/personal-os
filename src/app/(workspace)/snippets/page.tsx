import type { Metadata } from "next";
import { Suspense } from "react";
import { SnippetsView } from "@/features/snippets/SnippetsView";

export const metadata: Metadata = { title: "Snippets" };

export default function SnippetsPage() {
  return <Suspense><SnippetsView /></Suspense>;
}
