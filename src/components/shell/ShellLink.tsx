"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { navigateOffline } from "@/lib/pwa";

type ShellLinkProps = Omit<ComponentProps<typeof Link>, "href" | "onNavigate"> & { href: string };

export function ShellLink({ href, ...props }: ShellLinkProps) {
  return <Link {...props} href={href} onNavigate={(event) => {
    if (navigateOffline(href)) event.preventDefault();
  }} />;
}
