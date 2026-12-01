"use client";

import { usePathname } from "next/navigation";
import { ArrowCounterClockwise, ArrowLeft, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { ShellLink } from "@/components/shell/ShellLink";
import { Button, Card } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";

export default function WorkspaceError({ retry }: { retry: () => void }) {
  const t = useT();
  const onToday = usePathname() === "/";
  return (
    <Page title={t("shell.pageError")}>
      <Card strong className="max-w-lg">
        <div role="alert" className="flex items-start gap-3">
          <WarningCircle aria-hidden className="size-5 shrink-0 text-warning" />
          <p className="text-sm leading-relaxed text-fg-muted">{t("shell.pageErrorHint")}</p>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button variant="primary" onPress={retry}><ArrowCounterClockwise aria-hidden />{t("storage.retry")}</Button>
          <ShellLink href={onToday ? "/tasks" : "/"} className="flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-fg-muted hover:bg-fill hover:text-fg">
            <ArrowLeft aria-hidden className="size-4" />{t(onToday ? "nav.tasks" : "nav.today")}
          </ShellLink>
        </div>
      </Card>
    </Page>
  );
}
