"use client";

import { CalendarBlank, CheckSquare, Cloud, HeartPulse, IdCard, Kanban, Lock, Notebook, Repeat, UsersThree, Wallet } from "@/components/icons";
import { Card } from "@/components/ui/primitives";
import { cloudModules, readable, saveScope, SCOPE_MODULES, useScope, type ScopeModule } from "@/lib/assistant-scope";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

const ICONS: Record<ScopeModule, typeof Cloud> = {
  tasks: CheckSquare, calendar: CalendarBlank, notes: Notebook, habits: Repeat, finance: Wallet,
  health: HeartPulse, people: UsersThree, documents: IdCard, work: Kanban,
};

/** Which modules the assistant reads on this device and, in cloud chat, which of them it may send online. */
export function ScopePicker({ cloud }: { cloud: boolean }) {
  const t = useT();
  const scope = useScope();
  const toggle = (kind: "read" | "cloud", module: ScopeModule) => saveScope({ ...scope, [kind]: { ...scope[kind], [module]: !scope[kind][module] } });
  const shared = cloudModules(scope);
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold">{t("assistant.scope.title")}</h2>
        <p className="text-xs text-fg-muted" role="status">
          {t("assistant.scope.summary", { count: readable(scope).length, total: SCOPE_MODULES.length })}
          {cloud && <> · <span className={shared.length ? "text-warning" : undefined}>{t("assistant.scope.online", { count: shared.length })}</span></>}
        </p>
      </div>
      <p className="text-xs text-fg-muted">{t(cloud ? "assistant.scope.cloudHint" : "assistant.scope.hint")}</p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label={t("assistant.scope.title")}>
        {SCOPE_MODULES.map((module) => {
          const Icon = ICONS[module];
          const on = scope.read[module];
          const online = on && scope.cloud[module];
          const label = t(`assistant.scope.module.${module}`);
          return (
            <li key={module} className={cn("glass-soft flex min-w-0 items-center rounded-2xl transition-colors", on ? "ring-1 ring-accent/40" : "opacity-60")}>
              <button type="button" aria-pressed={on} onClick={() => toggle("read", module)} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3 text-left text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-accent">
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-xl", on ? "bg-accent-soft text-accent-text" : "bg-fill text-fg-muted")}><Icon className="size-4" /></span>
                <span className="text-[12px] leading-snug">{label}</span>
              </button>
              {cloud && (
                <button type="button" aria-pressed={online} disabled={!on} onClick={() => toggle("cloud", module)}
                  aria-label={t("assistant.scope.sendOnline", { module: label })} title={t(online ? "assistant.scope.isOnline" : "assistant.scope.isLocal")}
                  className={cn("mr-1.5 grid size-8 shrink-0 place-items-center rounded-xl transition-colors focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40", online ? "bg-warning/15 text-warning" : "text-fg-subtle hover:bg-fill")}>
                  {online ? <Cloud className="size-4" /> : <Lock className="size-4" />}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
