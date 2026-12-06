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
      { url: "/favicon.ico?v=axis", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/icons/favicon-16.png?v=axis", sizes: "16x16", type: "image/png" },
      { url: "/icons/favicon-32.png?v=axis", sizes: "32x32", type: "image/png" },
      { url: "/icons/icon.svg?v=axis", sizes: "any", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png?v=axis", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e9ebef" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0c10" },
  ],
};

/** Runs before first paint so the saved theme and accent apply without a flash. Keep in sync with applyAppearance(). */
const themeScript = `(function(){try{var d=document.documentElement,s=JSON.parse(localStorage.getItem("personal-os:theme")||"{}"),m=s.theme||"system",a={blue:[252,.1],sage:[155,.07],lavender:[295,.09],amber:[70,.1],rose:[12,.1],graphite:[260,.015]}[s.accent];d.dataset.theme=m==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):m;d.dataset.look=s.look||"glass";if(a){d.style.setProperty("--accent-h",a[0]);d.style.setProperty("--accent-c",a[1])}if(s.locale)d.lang=s.locale}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="cs" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* With credentials, so the manifest also loads on hosts that sit behind a sign-in (previews). */}
        <link rel="manifest" href="/manifest.webmanifest?v=axis" crossOrigin="use-credentials" />
      </head>
      <body className="antialiased">
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
