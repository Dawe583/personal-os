import type { Metadata } from "next";
import "../globals.css";

export const metadata: Metadata = {
  title: "Personal OS — Booking",
  description: "Pick a slot to request a meeting.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function MeetLayout({ children }: LayoutProps<"/meet">) {
  return <html lang="en"><body className="meet-body">{children}</body></html>;
}
