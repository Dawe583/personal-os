import { Suspense } from "react";
import { BookMeet } from "@/features/meet/BookMeet";

export const instant = false;

export default async function MeetSlugPage({ params }: PageProps<"/meet/[slug]">) {
  const { slug } = await params;
  return <Suspense><BookMeet slug={slug} /></Suspense>;
}
