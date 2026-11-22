import type { Metadata } from "next";
import "./portal.css";

export const metadata: Metadata = {
  title: "Agency Client Portal",
  description: "Project status, deliverables, and files for agency clients.",
  robots: { index: false, follow: false },
};

export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return <html lang="en"><body className="portal-body">{children}</body></html>;
}
