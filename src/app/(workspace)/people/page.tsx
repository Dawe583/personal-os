import type { Metadata } from "next";
import { Suspense } from "react";
import { PeopleView } from "@/features/people/PeopleView";

export const metadata: Metadata = { title: "People" };

export default function Page() {
  return <Suspense><PeopleView /></Suspense>;
}
