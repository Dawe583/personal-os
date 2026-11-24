"use client";

import { Lock } from "@/components/icons";
import { useState } from "react";
import { Dialog } from "@/components/ui/overlays";
import { Button, Input } from "@/components/ui/primitives";
import { MIN_PASSWORD_LENGTH } from "@/lib/backup-crypto";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function PasswordDialog({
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
