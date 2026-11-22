import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { PortalReportWriter } from "@/features/portal/PortalReportWriter";
import { portalConfig } from "@/features/portal/config";

export const metadata: Metadata = { title: "Client reports", robots: { index: false, follow: false } };

export default function Page() {
  return <Suspense fallback={null}><ConfiguredWriter /></Suspense>;
}

async function ConfiguredWriter() {
  await connection();
  const config = portalConfig(process.env.PORTAL_SUPABASE_URL, process.env.PORTAL_SUPABASE_PUBLISHABLE_KEY, process.env.NEXT_PUBLIC_SUPABASE_URL);
  return <PortalReportWriter config={config} />;
}
