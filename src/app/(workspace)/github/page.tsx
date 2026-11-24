import type { Metadata } from "next";
import { Suspense } from "react";
import { GithubView } from "@/features/github/GithubView";

export const metadata: Metadata = { title: "GitHub" };

export default function GithubPage() {
  return <Suspense><GithubView /></Suspense>;
}
