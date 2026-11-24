"use client";
import { readFinanceBackup } from "@/features/finance/portfolioState";
import { readFocusHistory } from "@/features/focus/state";

import { ArrowCounterClockwise, Check, Database, Desktop, DeviceMobile, DownloadSimple, Drop, Export, HardDrives, Keyboard, Lock, Moon, Notebook, Palette, Sun, Translate, Trash, UploadSimple, User, WifiSlash } from "@/components/icons";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Dialog } from "@/components/ui/overlays";
import { Button, Card, CardHeader, Input, Segmented } from "@/components/ui/primitives";
import { CalendarExportButton } from "@/components/ui/CalendarExportButton";
import { ACCENTS } from "@/lib/accents";
import { clearAttachments } from "@/lib/attachments";
import { BackupParseError, parseBackup, summarizeBackup, type Backup, type BackupSummary } from "@/lib/backup";
import { decryptBackup, EncryptedBackupError, MIN_PASSWORD_LENGTH, readEncryptedBackup, type EncryptedBackup } from "@/lib/backup-crypto";
import { downloadDeviceBackup, downloadEncryptedDeviceBackup, restoreDeviceBackup } from "@/lib/backup-device";
import { useOnline } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { promptInstall, useInstallState } from "@/lib/pwa";
import { emptyData, seedData } from "@/lib/seed";
import { replaceSavedWorkspace, snapshot, useStore } from "@/lib/store";
import { replaceWorkspaceWithSyncReview } from "@/lib/sync/extra-client";
import type { AccentId, Locale, LookMode, ThemeMode } from "@/lib/types";
import type { MessageKey } from "@/lib/locales/en";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { SyncCard } from "./SyncCard";
import { RemindersCard } from "./RemindersCard";
import { VoiceCard } from "@/features/voice/VoiceSettings";
import { AiCard } from "@/features/ai/AiSettings";

function Row({ label, hint, children }: { label: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2.5 border-t border-hairline py-3.5 first:border-t-0 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <p className="text-[14.5px] font-medium">{label}</p>
        {hint && <p className="mt-0.5 text-[13px] text-fg-muted">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SettingsView() {
  const t = useT();
  const settings = useStore((s) => s.settings);
  const saveStatus = useStore((s) => s.saveStatus);
  const { setSettings } = useStore.getState();
  const install = useInstallState();
  const online = useOnline();
  const fileRef = useRef<HTMLInputElement>(null);
  const [confirm, setConfirm] = useState<"sample" | "clear" | null>(null);

  const [pending, setPending] = useState<{ file: string; backup: Backup } | null>(null);
  const [applying, setApplying] = useState(false);

  const exportData = () => {
    downloadDeviceBackup();
    toast.success(t("settings.exported"));
  };

  const [locked, setLocked] = useState<{ file: string; envelope: EncryptedBackup } | null>(null);
  const [encrypting, setEncrypting] = useState(false);

  const importFailed = (error: unknown) => {
    const reason = error instanceof BackupParseError || error instanceof EncryptedBackupError ? error.reason : "shape";
    const path = error instanceof BackupParseError ? error.path : undefined;
    toast.error(t("settings.importFailed"), { description: path ? t("settings.importErrorAt", { path }) : t(`settings.importError.${reason === "password" ? "shape" : reason}` as MessageKey) });
  };

  const importData = async (file: File) => {
    try {
      const text = await file.text();
      const envelope = readEncryptedBackup(text);
      if (envelope) setLocked({ file: file.name, envelope });
      else setPending({ file: file.name, backup: parseBackup(text) });
    } catch (error) {
      importFailed(error);
    }
  };

  const unlock = async (password: string): Promise<boolean> => {
    if (!locked) return false;
    try {
      const backup = parseBackup(await decryptBackup(locked.envelope, password));
      setLocked(null);
      setPending({ file: locked.file, backup });
      return true;
    } catch (error) {
      if (error instanceof EncryptedBackupError && error.reason === "password") return false;
      setLocked(null);
      importFailed(error);
      return true;
    }
  };

  const exportEncrypted = async (password: string) => {
    await downloadEncryptedDeviceBackup(password);
    setEncrypting(false);
    toast.success(t("settings.exportedEncrypted"));
    return true;
  };

  return (
    <Page title={t("nav.settings")} subtitle={online ? t("settings.subtitle") : t("settings.offline")}>
      <div className="mx-auto flex max-w-3xl flex-col gap-4">
        <Card>
          <CardHeader icon={<Palette />} title={t("settings.appearance")} />
          <Row label={t("settings.theme")} hint={t("settings.themeHint")}>
            <Segmented<ThemeMode>
              label={t("settings.theme")}
              value={settings.theme}
              onChange={(theme) => setSettings({ theme })}
              options={[
                { value: "system", label: t("settings.theme.system"), icon: <Desktop /> },
                { value: "light", label: t("settings.theme.light"), icon: <Sun /> },
                { value: "dark", label: t("settings.theme.dark"), icon: <Moon /> },
              ]}
            />
          </Row>
          <Row label={t("settings.look")} hint={t("settings.lookHint")}>
            <Segmented<LookMode>
              label={t("settings.look")}
              value={settings.look}
              onChange={(look) => setSettings({ look })}
              options={[
                { value: "ink", label: t("settings.look.ink"), icon: <Notebook /> },
                { value: "glass", label: t("settings.look.glass"), icon: <Drop /> },
              ]}
            />
          </Row>
          <Row label={t("settings.accent")}>
            <div role="radiogroup" aria-label={t("settings.accent")} className="flex gap-2.5">
              {(Object.keys(ACCENTS) as AccentId[]).map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={settings.accent === id}
                  aria-label={t(`accent.${id}`)}
                  title={t(`accent.${id}`)}
                  onClick={() => setSettings({ accent: id })}
                  className={cn("grid size-8 place-items-center rounded-full text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_2px_6px_-2px_rgb(0_0_0/0.3)] transition-[transform,box-shadow] hover:scale-110 active:scale-95", settings.accent === id && "ring-2 ring-offset-2 ring-offset-(--bg)")}
                  style={{ background: ACCENTS[id].swatch, "--tw-ring-color": ACCENTS[id].swatch } as React.CSSProperties}
                >
                  {settings.accent === id && <Check className="size-4" weight="bold" />}
                </button>
              ))}
            </div>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={<User />} title={t("settings.general")} />
          <Row label={t("settings.name")} hint={t("settings.nameHint")}>
            <Input value={settings.name} onChange={(e) => setSettings({ name: e.target.value })} placeholder={t("settings.namePlaceholder")} aria-label={t("settings.name")} className="sm:w-56" />
          </Row>
          <Row label={<span className="flex items-center gap-2"><Translate className="size-4 text-fg-muted" />{t("settings.language")}</span>}>
            <Segmented<Locale>
              label={t("settings.language")}
              value={settings.locale}
              onChange={(locale) => setSettings({ locale })}
              options={[
                { value: "cs", label: "Čeština" },
                { value: "en", label: "English" },
              ]}
            />
          </Row>
          <Row label={t("settings.weekStart")}>
            <Segmented<"0" | "1">
              label={t("settings.weekStart")}
              value={`${settings.weekStartsOn}`}
              onChange={(v) => setSettings({ weekStartsOn: Number(v) as 0 | 1 })}
              options={[
                { value: "1", label: t("settings.monday") },
                { value: "0", label: t("settings.sunday") },
              ]}
            />
          </Row>
          <Row label={t("shortcuts.title")}>
            <Button onClick={(event) => useUI.getState().openShortcuts(event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined)}>
              <Keyboard aria-hidden />
              {t("shortcuts.open")}
            </Button>
          </Row>
        </Card>

        <Card>
          <CardHeader icon={<DeviceMobile />} title={t("settings.install")} />
          <Row
            label={install === "installed" ? t("settings.installed") : t("settings.installApp")}
            hint={install === "ios" ? <span className="inline-flex flex-wrap items-center gap-1">{t("settings.installIos")} <Export className="inline size-3.5" /></span> : install === "unavailable" ? t("settings.installUnavailable") : t("settings.installHint")}
          >
            {install === "available" && (
              <Button variant="primary" onClick={() => void promptInstall()}>
                <HardDrives />
                {t("settings.installButton")}
              </Button>
            )}
            {install === "installed" && <Check className="size-5 text-success" />}
          </Row>
          <Row label={t("settings.offlineTitle")} hint={t("settings.offlineHint")}>
            <WifiSlash className={cn("size-5", online ? "text-fg-subtle" : "text-warning")} />
          </Row>
        </Card>

        <SyncCard />
        <RemindersCard />
        <VoiceCard />
        <AiCard />

        <Card>
          <CardHeader icon={<Database />} title={t("settings.data")} />
          <Row label={t("storage.workspace")}>
            <p role="status" className="text-sm text-fg-muted">{t(`storage.${saveStatus}`)}</p>
          </Row>
          <Row label={t("settings.export")} hint={t("settings.exportHint")}>
            <div className="flex max-w-full flex-wrap gap-2">
              <Button onClick={exportData}>
                <DownloadSimple />
                {t("settings.exportButton")}
              </Button>
              <Button onClick={() => setEncrypting(true)}>
                <Lock />
                {t("settings.exportEncryptedButton")}
              </Button>
              <Button onClick={() => fileRef.current?.click()}>
                <UploadSimple />
                {t("settings.importButton")}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void importData(file);
                  e.target.value = "";
                }}
              />
            </div>
          </Row>
          <Row label={t("calendar.export")} hint={t("calendar.exportHint")}>
            <CalendarExportButton />
          </Row>
          <Row label={t("settings.sample")} hint={t("settings.sampleHint")}>
            <Button onClick={() => setConfirm("sample")}>
              <ArrowCounterClockwise />
              {t("settings.sampleButton")}
            </Button>
          </Row>
          <Row label={t("settings.clear")} hint={t("settings.clearHint")}>
            <Button variant="danger" onClick={() => setConfirm("clear")} className="border border-danger/25">
              <Trash />
              {t("settings.clearButton")}
            </Button>
          </Row>
        </Card>

        <p className="px-1 text-center text-xs text-fg-subtle">Personal OS · {t("settings.about")}</p>
      </div>

      <Dialog open={confirm !== null} onOpenChange={(o) => !o && !applying && setConfirm(null)} title={confirm === "clear" ? t("settings.clearConfirm") : t("settings.sampleConfirm")} description={t("settings.confirmHint")}>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="ghost" onClick={exportData} disabled={applying}>{t("settings.restoreExportFirst")}</Button>
          <Button onClick={() => setConfirm(null)} disabled={applying}>{t("common.cancel")}</Button>
          <Button
            variant="primary"
            className={confirm === "clear" ? "bg-danger text-white shadow-none" : undefined}
            disabled={applying}
            onClick={async () => {
              setApplying(true);
              const { settings } = useStore.getState();
              const data = confirm === "clear" ? emptyData(settings) : { ...seedData(settings.locale), settings };
              if (await replaceWorkspaceWithSyncReview(() => replaceSavedWorkspace(data))) {
                if (confirm === "clear") void clearAttachments();
                setConfirm(null);
                toast.success(t("settings.done"));
              } else {
                toast.error(t("settings.writeFailed"));
              }
              setApplying(false);
            }}
          >
            {confirm === "clear" ? t("settings.clearButton") : t("settings.sampleButton")}
          </Button>
        </div>
      </Dialog>
      <PasswordDialog
        open={encrypting}
        onClose={() => setEncrypting(false)}
        title={t("settings.encryptTitle")}
        description={t("settings.encryptHint")}
        confirmLabel={t("settings.encryptConfirm")}
        withRepeat
        onSubmit={exportEncrypted}
      />
      <PasswordDialog
        open={locked !== null}
        onClose={() => setLocked(null)}
        title={t("settings.unlockTitle")}
        description={locked ? t("settings.unlockHint", { file: locked.file }) : undefined}
        confirmLabel={t("settings.unlockConfirm")}
        onSubmit={unlock}
      />
      <Dialog
        open={pending !== null}
        onOpenChange={(o) => !o && !applying && setPending(null)}
        title={t("settings.restoreTitle")}
        description={t("settings.restoreHint")}
        className="sm:max-w-lg"
      >
        {pending && (
          <RestorePreview
            file={pending.file}
            exportedAt={pending.backup.exportedAt}
            incoming={summarizeBackup(pending.backup.data, pending.backup.finance ?? readFinanceBackup(), pending.backup.focus ?? readFocusHistory())}
            current={summarizeBackup(snapshot(useStore.getState()), readFinanceBackup(), readFocusHistory())}
            keepsFocusHistory={!pending.backup.focus}
            locale={pending.backup.data.settings.locale}
            applying={applying}
            onExport={exportData}
            onCancel={() => setPending(null)}
            onConfirm={async () => {
              setApplying(true);
              if (await replaceWorkspaceWithSyncReview(() => restoreDeviceBackup(pending.backup))) {
                setPending(null);
                toast.success(t("settings.imported"));
              } else {
                toast.error(t("settings.restoreWriteFailed"));
              }
              setApplying(false);
            }}
          />
        )}
      </Dialog>
    </Page>
  );
}

function PasswordDialog({
  open,
  onClose,
  title,
  description,
  confirmLabel,
  withRepeat = false,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  confirmLabel: string;
  withRepeat?: boolean;
  /** Resolves false when the password is wrong, keeping the dialog open. */
  onSubmit: (password: string) => Promise<boolean>;
}) {
  const t = useT();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const reset = () => {
    setPassword("");
    setRepeat("");
    setWrong(false);
  };
  const tooShort = withRepeat && password.length < MIN_PASSWORD_LENGTH;
  const mismatch = withRepeat && repeat.length > 0 && repeat !== password;
  const ready = password.length > 0 && !tooShort && (!withRepeat || repeat === password);
  const error = wrong ? t("settings.passwordWrong") : mismatch ? t("settings.passwordMismatch") : undefined;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o || busy) return;
        reset();
        onClose();
      }}
      title={title}
      description={description}
    >
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ready || busy) return;
          setBusy(true);
          const ok = await onSubmit(password).catch(() => false);
          setBusy(false);
          if (ok) reset();
          else setWrong(true);
        }}
      >
        <Input
          type="password"
          autoComplete={withRepeat ? "new-password" : "current-password"}
          aria-label={t("settings.password")}
          placeholder={t("settings.password")}
          value={password}
          autoFocus
          onChange={(e) => {
            setPassword(e.target.value);
            setWrong(false);
          }}
        />
        {withRepeat && (
          <Input
            type="password"
            autoComplete="new-password"
            aria-label={t("settings.passwordRepeat")}
            placeholder={t("settings.passwordRepeat")}
            value={repeat}
            onChange={(e) => setRepeat(e.target.value)}
          />
        )}
        <p role={error ? "alert" : undefined} className={cn("text-[13px]", error ? "text-danger" : "text-fg-muted")}>
          {error ?? (withRepeat ? t("settings.passwordRule", { n: MIN_PASSWORD_LENGTH }) : t("settings.unlockNote"))}
        </p>
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={() => { reset(); onClose(); }} disabled={busy}>{t("common.cancel")}</Button>
          <Button type="submit" variant="primary" disabled={!ready || busy}>
            <Lock />
            {busy ? t("settings.passwordWorking") : confirmLabel}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

const SUMMARY_KEYS = ["tasks", "projects", "notes", "bookmarks", "habits", "goals", "transactions", "subscriptions", "diary", "health", "learning", "people", "documents", "invoices", "jobs", "offers", "cashflow", "launches", "focusDays", "focusSessions", "positions", "trades", "alerts", "customTickers", "taxYears", "paperwork", "voice", "aiExamples", "assets", "timeEntries", "timesheets", "expenses", "contracts", "vehicles", "trips", "meetings", "bookingRules", "snippets", "sites"] as const satisfies readonly (keyof BackupSummary)[];

function RestorePreview({
  file,
  exportedAt,
  incoming,
  current,
  keepsFocusHistory,
  locale,
  applying,
  onExport,
  onCancel,
  onConfirm,
}: {
  file: string;
  exportedAt: string;
  incoming: BackupSummary;
  current: BackupSummary;
  keepsFocusHistory: boolean;
  locale: Locale;
  applying: boolean;
  onExport: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const t = useT();
  const uiLocale = useStore((s) => s.settings.locale);
  const date = exportedAt ? new Date(exportedAt).toLocaleString(uiLocale === "cs" ? "cs-CZ" : "en-US", { dateStyle: "medium", timeStyle: "short" }) : t("settings.restoreUnknownDate");
  return (
    <div className="space-y-4" data-testid="restore-preview">
      <div className="rounded-xl border border-hairline bg-fill px-3.5 py-2.5 text-[13px]">
        <p className="truncate font-medium text-fg">{file}</p>
        <p className="text-fg-muted">{t("settings.restoreExported", { date })}</p>
      </div>
      <div className="overflow-hidden rounded-xl border border-hairline">
        <table className="w-full text-[13px]">
          <thead className="bg-fill text-left text-[11px] tracking-[0.04em] text-fg-subtle uppercase">
            <tr>
              <th className="px-3.5 py-2 font-semibold">{t("settings.restoreWhat")}</th>
              <th className="px-3.5 py-2 text-right font-semibold">{t("settings.restoreNow")}</th>
              <th className="px-3.5 py-2 text-right font-semibold">{t("settings.restoreBackup")}</th>
            </tr>
          </thead>
          <tbody>
            {SUMMARY_KEYS.map((key) => {
              const unchanged = keepsFocusHistory && (key === "focusDays" || key === "focusSessions");
              return (
                <tr key={key} className="border-t border-hairline">
                  <th scope="row" className="px-3.5 py-1.5 text-left font-normal text-fg">{t(`settings.restore.${key}`)}</th>
                  <td className="px-3.5 py-1.5 text-right text-fg-muted tabular-nums">{current[key]}</td>
                  <td className={cn("px-3.5 py-1.5 text-right tabular-nums", unchanged ? "text-fg-muted" : incoming[key] < current[key] ? "font-semibold text-danger" : "font-semibold text-fg")}>
                    {unchanged ? t("settings.restore.unchanged") : incoming[key]}
                  </td>
                </tr>
              );
            })}
            <tr className="border-t border-hairline">
              <td className="px-3.5 py-1.5 text-fg">{t("settings.restore.settings")}</td>
              <td className="px-3.5 py-1.5" />
              <td className="px-3.5 py-1.5 text-right text-fg-muted">{locale === "cs" ? "Čeština" : "English"}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[13px] text-fg-muted">{t("settings.restoreWarning")}</p>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Button variant="ghost" onClick={onExport} disabled={applying}>
          <DownloadSimple />
          {t("settings.restoreExportFirst")}
        </Button>
        <div className="flex gap-2 max-sm:[&>*]:flex-1">
          <Button onClick={onCancel} disabled={applying}>{t("common.cancel")}</Button>
          <Button variant="primary" className="bg-danger text-white shadow-none" onClick={onConfirm} disabled={applying}>
            <UploadSimple />
            {t("settings.restoreConfirm")}
          </Button>
        </div>
      </div>
    </div>
  );
}
