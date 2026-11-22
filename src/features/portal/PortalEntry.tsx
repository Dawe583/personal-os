import { Suspense } from "react";
import { connection } from "next/server";
import { PortalClient } from "./PortalClient";
import { portalConfig } from "./config";
import { PortalLayout, PortalMessage } from "./PortalView";

export function PortalEntry({ client }: { client?: Promise<string> }) {
  return <Suspense fallback={<PortalLayout><PortalMessage title="Opening the portal" detail="Checking availability…" /></PortalLayout>}>
    <ConfiguredPortal client={client} />
  </Suspense>;
}

async function ConfiguredPortal({ client }: { client?: Promise<string> }) {
  await connection();
  const config = portalConfig(process.env.PORTAL_SUPABASE_URL, process.env.PORTAL_SUPABASE_PUBLISHABLE_KEY, process.env.NEXT_PUBLIC_SUPABASE_URL);
  return <PortalClient config={config} slug={await client} />;
}
