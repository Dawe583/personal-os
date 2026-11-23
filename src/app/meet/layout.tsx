import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Personal OS — Booking",
  description: "Pick a slot to request a meeting.",
  robots: { index: false, follow: false },
};

export default function MeetLayout({ children }: LayoutProps<"/meet">) {
  return <html lang="cs"><body className="meet-body">{children}</body></html>;
}
