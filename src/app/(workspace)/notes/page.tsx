import type { Metadata } from "next";
import { NotesView } from "@/features/notes/NotesView";

export const metadata: Metadata = { title: "Notes" };

export default function Page() {
  return <NotesView />;
}
