"use client";

import { CalendarBlank, CheckSquare, Copy, DownloadSimple, HeartPulse, IdCard, Kanban, Lock, Notebook, Plugs, Repeat, UsersThree, Wallet } from "@/components/icons";
import { motion, useReducedMotion } from "motion/react";
import { useEffect } from "react";
import { toast } from "sonner";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { loadScope, readable, saveScope, SCOPE_MODULES, useScope, type ScopeModule } from "@/lib/assistant-scope";
import { useT } from "@/lib/i18n";
import { downloadMcpSnapshot } from "@/lib/mcp-snapshot-device";
import { cn } from "@/lib/utils";

const ICONS: Record<ScopeModule, typeof CheckSquare> = {
  tasks: CheckSquare, calendar: CalendarBlank, notes: Notebook, habits: Repeat, finance: Wallet,
  health: HeartPulse, people: UsersThree, documents: IdCard, work: Kanban,
};

const CLIENTS = ["Claude Desktop", "Cursor", "Devin"] as const;

function configJson() {
  return JSON.stringify(
    {
      mcpServers: {
        "personal-os": {
          command: "node",
          args: ["<repo>/scripts/personal-os-mcp.mjs", "--snapshot", "<downloads>/personal-os-mcp-snapshot.json"],
        },
      },
    },
    null,
    2,
  );
}

/** Local read-only MCP server: pick the modules in the snapshot, export it, paste the config into a client. */
export function McpCard() {
  const t = useT();
  const scope = useScope();
  const reduce = useReducedMotion();
  const toggle = (module: ScopeModule) => saveScope({ ...scope, read: { ...scope.read, [module]: !scope.read[module] } });

  // Same persisted Assistant scope the Assistant panel loads — without it, defaults would overwrite saved choices.
  useEffect(() => {
    loadScope();
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(configJson());
      toast.success(t("mcp.copied"));
    } catch {
      toast.error(t("mcp.copyFailed"));
    }
  };

  return (
    <Card id="mcp" className="scroll-mt-6">
      <CardHeader
        icon={<Plugs />}
        title={t("mcp.title")}
        action={<span className="inline-flex items-center gap-1 rounded-full bg-fill px-2 py-0.5 font-medium text-fg-muted"><Lock aria-hidden />{t("mcp.readonly")}</span>}
      />
      <p className="mb-4 text-[13px] leading-relaxed text-fg-muted">{t("mcp.hint")}</p>

      <div className="border-t border-hairline py-3.5">
        <p className="text-[14.5px] font-medium">{t("mcp.modules")}</p>
        <p className="mt-0.5 text-[13px] text-fg-muted" role="status">{t("mcp.modulesHint", { count: readable(scope).length, total: SCOPE_MODULES.length })}</p>
        <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label={t("mcp.modules")}>
          {SCOPE_MODULES.map((module) => {
            const Icon = ICONS[module];
            const on = scope.read[module];
            return (
              <li key={module} className={cn("glass-soft flex min-w-0 items-center rounded-2xl transition-colors", on ? "ring-1 ring-accent/40" : "opacity-60")}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(module)}
                  className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl px-3 text-left text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <span className={cn("grid size-7 shrink-0 place-items-center rounded-xl", on ? "bg-accent-soft text-accent-text" : "bg-fill text-fg-muted")}><Icon className="size-4" /></span>
                  <span className="truncate">{t(`assistant.scope.module.${module}`)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="border-t border-hairline py-3.5">
        <p className="text-[14.5px] font-medium">{t("mcp.steps")}</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-fg-muted marker:text-fg-subtle">
          <li>{t("mcp.step1")}</li>
          <li>{t("mcp.step2")}</li>
          <li>{t("mcp.step3")}</li>
        </ol>
        <div className="mt-3 flex max-w-full flex-wrap gap-2">
          <Button variant="primary" onPress={() => { downloadMcpSnapshot(); toast.success(t("mcp.exported")); }}>
            <DownloadSimple />
            {t("mcp.export")}
          </Button>
        </div>
      </div>

      <div className="border-t border-hairline pt-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[14.5px] font-medium">{t("mcp.config")}</p>
          <div className="flex gap-1.5" role="group" aria-label={t("mcp.clients")}>
            {CLIENTS.map((name) => <span key={name} className="rounded-full bg-fill px-2 py-0.5 text-[11px] font-medium text-fg-muted">{name}</span>)}
          </div>
        </div>
        <motion.div
          initial={reduce ? false : { opacity: 0, y: 8 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.35, ease: "easeOut" }}
          className="relative mt-3"
        >
          <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-all rounded-xl border border-hairline bg-fill p-3.5 text-[11.5px] leading-relaxed" data-testid="mcp-config">{configJson()}</pre>
          <Button size="sm" variant="ghost" className="absolute top-2 right-2" onPress={() => void copy()}>
            <Copy />
            {t("mcp.copy")}
          </Button>
        </motion.div>
        <p className="mt-2 text-[12px] leading-relaxed text-fg-subtle">{t("mcp.privacy")}</p>
      </div>
    </Card>
  );
}
