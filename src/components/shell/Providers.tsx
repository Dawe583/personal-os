"use client";

import { useEffect, type ReactNode } from "react";
import { toast, Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlays";
import { TaskDialog } from "@/features/tasks/TaskDialog";
import { isTypingTarget } from "@/lib/hooks";
import { resolveTheme, startPersistence, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { translate } from "@/lib/i18n";
import { CommandPalette } from "./CommandPalette";
import { QuickCapture } from "./QuickCapture";

function registerServiceWorker() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DISABLE_SW === "1" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {
    // Without a worker the app still works; it just needs the network to load.
  });
}

export function Providers({ children }: { children: ReactNode }) {
  const hydrated = useStore((s) => s.hydrated);
  const theme = useStore((s) => s.settings.theme);

  useEffect(() => {
    const stop = startPersistence();
    void useStore.getState().hydrate().catch(() => {
      toast.error(translate(useStore.getState().settings.locale, "notes.storageReadError"), { id: "storage-read-error", duration: Infinity });
    });
    registerServiceWorker();
    return stop;
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.setPalette(!ui.paletteOpen);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (ui.paletteOpen || ui.captureOpen || ui.taskId || document.querySelector('[role="dialog"][data-state="open"]')) return;
      if (e.key === "n" || e.key === "c") {
        e.preventDefault();
        ui.openCapture("task");
      } else if (e.key === "/") {
        e.preventDefault();
        ui.setPalette(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <TooltipProvider delayDuration={350}>
      {children}
      {hydrated && (
        <>
          <CommandPalette />
          <QuickCapture />
          <TaskDialog />
        </>
      )}
      <Toaster
        style={{ pointerEvents: "auto" }}
        theme={hydrated ? resolveTheme(theme) : "system"}
        position="top-center"
        offset={16}
        toastOptions={{
          classNames: {
            toast: "glass-strong !rounded-2xl !border-glass-border !text-fg !font-sans",
            description: "wrap-anywhere !text-fg-muted",
            actionButton: "!bg-accent !text-accent-fg !rounded-lg !font-medium",
          },
        }}
      />
    </TooltipProvider>
  );
}
