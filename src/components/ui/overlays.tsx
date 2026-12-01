"use client";

import { X } from "@/components/icons";
import { Dialog as D, DropdownMenu as M, Switch as S, Tooltip as T } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const overlayCls =
  "fixed inset-0 z-50 bg-black/25 backdrop-blur-[3px] fade-in dark:bg-black/55";

/** Centered dialog on desktop, bottom sheet on phones. */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  className,
  bodyClassName,
  hideTitle,
  onOpenAutoFocus,
  onCloseAutoFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
  hideTitle?: boolean;
  onOpenAutoFocus?: ComponentProps<typeof D.Content>["onOpenAutoFocus"];
  onCloseAutoFocus?: ComponentProps<typeof D.Content>["onCloseAutoFocus"];
}) {
  const t = useT();
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className={overlayCls} />
        <D.Content
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          onInteractOutside={(event) => {
            if (event.target instanceof Element && event.target.closest("[data-sonner-toaster]")) event.preventDefault();
          }}
          className={cn(
            "workspace-dialog glass-strong pop-in fixed z-50 flex max-h-[88dvh] w-full flex-col overflow-hidden outline-none",
            "inset-x-0 bottom-0 rounded-t-[20px] pb-[env(safe-area-inset-bottom)]",
            "sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[26px] sm:pb-0",
            className,
          )}
        >
          <div className={cn("flex items-start justify-between gap-3 px-4 pt-4 sm:gap-4 sm:px-5 sm:pt-5", hideTitle && "sr-only")}>
            <div className="min-w-0">
              <D.Title className="text-[16px] font-semibold tracking-tight sm:text-[17px]">{title}</D.Title>
              {description ? <D.Description className="dialog-description mt-0.5 text-[13px] text-fg-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
            </div>
            <D.Close className="dialog-close -mt-1 -mr-1 grid size-10 shrink-0 place-items-center rounded-full text-fg-muted hover:bg-fill hover:text-fg" aria-label={t("common.close")}>
              <X weight="bold" className="size-4" />
            </D.Close>
          </div>
          <div className={cn("min-h-0 flex-1 overflow-y-auto p-4 sm:p-5", bodyClassName)}>{children}</div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;

export function MenuContent({ className, ...props }: ComponentProps<typeof M.Content>) {
  return (
    <M.Portal>
      <M.Content
        sideOffset={6}
        collisionPadding={10}
        className={cn("glass-strong pop-in z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-44 overflow-y-auto overscroll-contain rounded-2xl p-1.5 outline-none", className)}
        {...props}
      />
    </M.Portal>
  );
}

export function MenuItem({ className, danger, ...props }: ComponentProps<typeof M.Item> & { danger?: boolean }) {
  return (
    <M.Item
      className={cn(
        "workspace-menu-item flex min-h-9 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm outline-none select-none data-[highlighted]:bg-fill-strong [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-muted",
        danger && "text-danger [&_svg]:text-danger",
        className,
      )}
      {...props}
    />
  );
}

export function MenuLabel({ className, ...props }: ComponentProps<typeof M.Label>) {
  return <M.Label className={cn("px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-wide text-fg-subtle uppercase", className)} {...props} />;
}

export function MenuSeparator() {
  return <M.Separator className="mx-1 my-1.5 h-px bg-hairline" />;
}

export function Tip({ label, children, side = "top" }: { label: ReactNode; children: ReactNode; side?: "top" | "right" | "bottom" | "left" }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content side={side} sideOffset={8} className="glass-strong pop-in z-[60] rounded-lg px-2 py-1 text-xs font-medium text-fg">
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}

export const TooltipProvider = T.Provider;

export function Switch({ className, ...props }: ComponentProps<typeof S.Root>) {
  return (
    <S.Root
      className={cn("workspace-switch relative h-[26px] w-[44px] shrink-0 rounded-full bg-fill-strong transition-colors data-[state=checked]:bg-accent", className)}
      {...props}
    >
      <S.Thumb className="block size-[22px] translate-x-0.5 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/0.25)] transition-transform duration-200 ease-[cubic-bezier(0.3,1.4,0.5,1)] data-[state=checked]:translate-x-5" />
    </S.Root>
  );
}
