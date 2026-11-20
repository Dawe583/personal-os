"use client";

import type { ReactNode } from "react";
import { FocusPill, FocusPillSpacer } from "@/features/focus/FocusPill";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Dock } from "./Dock";
import { Sidebar } from "./Sidebar";

function Skeleton() {
  return (
    <div className="mx-auto w-full max-w-[1180px] animate-pulse px-4 pt-8 sm:px-6 lg:px-8" aria-hidden>
      <div className="h-4 w-32 rounded-full bg-fill-strong" />
      <div className="mt-3 h-9 w-56 rounded-full bg-fill-strong" />
      <div className="mt-8 grid gap-4 lg:grid-cols-3">
        <div className="glass h-56 rounded-(--radius-card) lg:col-span-2" />
        <div className="glass h-56 rounded-(--radius-card)" />
        <div className="glass h-44 rounded-(--radius-card)" />
        <div className="glass h-44 rounded-(--radius-card) lg:col-span-2" />
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const hydrated = useStore((s) => s.hydrated);
  const collapsed = useStore((s) => s.settings.sidebarCollapsed);
  return (
    <>
      <div className="ambient">
        <i />
      </div>
      {hydrated && <Sidebar />}
      <main
        id="main"
        className={cn(
          "pb-safe-dock min-h-dvh transition-[padding] duration-200 lg:pb-10",
          collapsed ? "lg:pl-[calc(68px+12px)]" : "lg:pl-[calc(var(--sidebar-w)+12px)]",
        )}
      >
        {hydrated ? children : <Skeleton />}
        {hydrated && <FocusPillSpacer />}
      </main>
      {hydrated && <FocusPill />}
      {hydrated && <Dock />}
    </>
  );
}
