import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { Providers } from "@/components/shell/Providers";
import "../globals.css";

export const metadata: Metadata = {
  title: { default: "Personal OS", template: "%s · Personal OS" },
  description: "Your day, tasks, notes, habits and markets in one calm, offline-first place.",
  applicationName: "Personal OS",
  appleWebApp: { capable: true, title: "Personal OS", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/icon.svg", type: "image/svg+xml" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5f5f7" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0d10" },
  ],
};

/** Runs before first paint so the saved theme and accent apply without a flash. Keep in sync with applyAppearance(). */
const themeScript = `(function(){try{var d=document.documentElement,s=JSON.parse(localStorage.getItem("personal-os:theme")||"{}"),m=s.theme||"system",a={blue:[252,.1],sage:[155,.07],lavender:[295,.09],amber:[70,.1],rose:[12,.1],graphite:[260,.015]}[s.accent];d.dataset.theme=m==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):m;if(a){d.style.setProperty("--accent-h",a[0]);d.style.setProperty("--accent-c",a[1])}if(s.locale)d.lang=s.locale}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="cs" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* With credentials, so the manifest also loads on hosts that sit behind a sign-in (previews). */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
      </head>
      <body className="antialiased">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
