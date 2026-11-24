"use client";

import type { ReactNode } from "react";
import { Handshake } from "@/components/icons";
import { ShellLink } from "@/components/shell/ShellLink";
import { clientHref } from "@/lib/clients";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Backlink from any module to the client's 360 page. */
export function ClientLink({ name, className, children }: { name: string; className?: string; children?: ReactNode }) {
  const t = useT();
  if (!name.trim()) return <>{children}</>;
  const href = clientHref(name);
  return (
    <ShellLink
      href={href}
      data-testid="client-link"
      title={t("clients.open", { name })}
      className={cn("inline-flex min-w-0 items-center gap-1 text-accent-text hover:underline [&_svg]:size-3.5 [&_svg]:shrink-0", className)}
    >
      {children ?? <><Handshake aria-hidden /><span className="truncate">{name}</span></>}
    </ShellLink>
  );
}
