"use client";

import { MotionConfig } from "motion/react";
import { IconContext } from "@phosphor-icons/react";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlays";
import { useFocusPillVisible } from "@/features/focus/FocusPill";
import { TaskDialog } from "@/features/tasks/TaskDialog";
import { isTypingTarget, useMediaQuery } from "@/lib/hooks";
import { resolveTheme, startPersistence, useStore } from "@/lib/store";
import { startSync } from "@/lib/sync/client";
import { useUI } from "@/lib/ui";
import { useT } from "@/lib/i18n";
import { CommandPalette } from "./CommandPalette";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { EXTRA_NAV, isActive, NAV, SETTINGS_NAV, WORKSPACE_SUBPAGE_LABEL } from "./nav";
import { QuickCapture } from "./QuickCapture";

function registerServiceWorker() {
  if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DISABLE_SW === "1" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(`/sw.js?build=${process.env.NEXT_PUBLIC_SW_BUILD}`, { updateViaCache: "none" }).catch(() => {
    // Without a worker the app still works; it just needs the network to load.
  });
}

/**
 * The language is a local setting the server never sees, so route metadata is always English.
 * Keep the tab title in the chosen language, also after a navigation writes the static one back.
 */
function useLocalizedTitle(enabled: boolean) {
  const pathname = usePathname();
  const t = useT();
  useEffect(() => {
    if (!enabled) return;
    const item = [...NAV, ...EXTRA_NAV, SETTINGS_NAV].find((n) => n.href !== "/" && isActive(pathname, n.href));
    const label = WORKSPACE_SUBPAGE_LABEL[pathname] ?? item?.label;
    const title = label ? `${t(label)} · Personal OS` : "Personal OS";
    const apply = () => {
      if (document.title !== title) document.title = title;
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [enabled, pathname, t]);
}

export function Providers({ children }: { children: ReactNode }) {
  const hydrated = useStore((s) => s.hydrated);
  const pathname = usePathname();
  const linkedTaskId = useUI((s) => s.linkedTaskId);
  useLocalizedTitle(hydrated);
  const theme = useStore((s) => s.settings.theme);
  // Below the sidebar breakpoint a toast sits above the bottom dock (and the focus pill), clear of the page header and its actions.
  const desktop = useMediaQuery("(min-width: 1024px)");
  const pill = useFocusPillVisible();
  const phoneOffset = { bottom: `calc(var(--dock-h) + env(safe-area-inset-bottom) + ${pill ? 80 : 22}px)`, left: 12, right: 12 };

  useEffect(() => {
    if (!linkedTaskId) return;
    const closeIfUnlinked = () => {
      const linked = useUI.getState().linkedTaskId;
      if (!linked) return;
      const params = new URLSearchParams(window.location.search);
      if (window.location.pathname !== "/tasks" || params.get("task") !== linked) useUI.getState().openTask(null);
    };
    closeIfUnlinked();
    window.addEventListener("popstate", closeIfUnlinked);
    return () => window.removeEventListener("popstate", closeIfUnlinked);
  }, [linkedTaskId, pathname]);

  useEffect(() => {
    const stop = startPersistence();
    const stopSync = startSync();
    void useStore.getState().hydrate();
    registerServiceWorker();
    return () => {
      stopSync();
      stop();
    };
  }, []);

  useEffect(() => {
    // During Spotlight's entrance animation, Radix can dismiss its parent too.
    // Handle Escape first so one key closes only the top dialog.
    const onPaletteEscape = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing || !useUI.getState().paletteOpen) return;
      e.preventDefault();
      e.stopPropagation();
      useUI.getState().setPalette(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const ui = useUI.getState();
      if (!useStore.getState().hydrated || e.isComposing || ui.shortcutsOpen) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.setPalette(!ui.paletteOpen);
        return;
      }
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || isTypingTarget(e.target)) return;
      if (ui.paletteOpen || ui.captureOpen || ui.taskId || document.querySelector('[role="dialog"][data-state="open"]')) return;
      if (e.key === "n" || e.key === "c") {
        e.preventDefault();
        ui.openCapture("task");
      } else if (e.key === "/") {
        e.preventDefault();
        ui.setPalette(true);
      } else if (e.key === "?") {
        e.preventDefault();
        ui.openShortcuts();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keydown", onPaletteEscape, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keydown", onPaletteEscape, true);
    };
  }, []);

  return (
    <MotionConfig reducedMotion="user">
    <IconContext.Provider value={{ weight: "duotone", "aria-hidden": true }}>
    <TooltipProvider delayDuration={350}>
      {children}
      {hydrated && (
        <>
          <CommandPalette />
          <KeyboardShortcuts />
          <QuickCapture />
          <TaskDialog />
        </>
      )}
      <Toaster
        style={{ pointerEvents: "auto" }}
        theme={hydrated ? resolveTheme(theme) : "system"}
        position={desktop ? "top-center" : "bottom-center"}
        offset={desktop ? 16 : phoneOffset}
        mobileOffset={desktop ? 16 : phoneOffset}
        toastOptions={{
          classNames: {
            toast: "glass-strong !rounded-2xl !border-glass-border !text-fg !font-sans",
            description: "wrap-anywhere !text-fg-muted",
            actionButton: "!bg-accent !text-accent-fg !rounded-lg !font-medium !h-7 !px-2.5",
          },
        }}
      />
    </TooltipProvider>
    </IconContext.Provider>
    </MotionConfig>
  );
}
