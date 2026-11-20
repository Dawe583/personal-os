"use client";

import { ArrowSquareOut, ChartLineUp, LinkSimple, Plugs } from "@phosphor-icons/react";
import { useState } from "react";
import { toast } from "sonner";
import { Button, Card, Input } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { normalizeUrl } from "./embed";

function ConnectForm() {
  const t = useT();
  const setSettings = useStore((s) => s.setSettings);
  const [value, setValue] = useState("");
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row"
      onSubmit={(e) => {
        e.preventDefault();
        const url = normalizeUrl(value);
        if (!url) return void toast.error(t("finance.invalidUrl"));
        setSettings({ openTerminalUrl: url });
      }}
    >
      <div className="relative flex-1">
        <LinkSimple className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-fg-subtle" />
        <Input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://openterminal.vercel.app" aria-label={t("finance.urlLabel")} className="pl-10" />
      </div>
      <Button type="submit" variant="primary" disabled={!value.trim()}>
        {t("finance.connect")}
      </Button>
    </form>
  );
}

/** Optional second mode: the user's own OpenTerminal deployment, framed inside the app. */
export function EmbedPanel() {
  const t = useT();
  const url = useStore((s) => s.settings.openTerminalUrl);
  const setSettings = useStore((s) => s.setSettings);

  if (!url) {
    return (
      <Card>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
          <div className="grid size-12 shrink-0 place-items-center rounded-2xl bg-accent-soft text-accent-text">
            <ChartLineUp className="size-6" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold tracking-tight">{t("finance.connectTitle")}</h2>
            <p className="mt-0.5 text-sm text-fg-muted">{t("finance.connectHint")}</p>
          </div>
          <div className="w-full lg:w-[420px]">
            <ConnectForm />
          </div>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={() => setSettings({ openTerminalUrl: "" })}>
          <Plugs />
          {t("finance.disconnect")}
        </Button>
        <Button size="sm" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
          <ArrowSquareOut />
          {t("finance.openTab")}
        </Button>
      </div>
      <Card className="overflow-hidden p-0">
        <iframe src={url} title="OpenTerminal" className="h-[calc(100dvh-280px)] min-h-[520px] w-full bg-transparent lg:h-[calc(100dvh-220px)]" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-forms allow-popups" />
      </Card>
      <p className="px-1 text-xs text-fg-subtle">{t("finance.embedHint")}</p>
    </div>
  );
}
