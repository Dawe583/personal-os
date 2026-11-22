import { PortalEntry } from "@/features/portal/PortalEntry";

export default function Page({ params }: PageProps<"/portal/[client]">) {
  return <PortalEntry client={params.then(({ client }) => client)} />;
}
