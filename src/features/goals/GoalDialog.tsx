"use client";

import { useState } from "react";
import { CalendarPicker } from "@/components/ui/calendar-picker";
import { Dialog } from "@/components/ui/overlays";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { ColorPicker } from "@/features/tasks/TasksView";
import { PALETTE } from "@/lib/accents";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Goal, GoalSource } from "@/lib/types";

export function GoalDialog({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const t = useT();
  const { addGoal, updateGoal } = useStore.getState();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [why, setWhy] = useState(goal?.why ?? "");
  const [target, setTarget] = useState(String(goal?.target ?? 10));
  const [unit, setUnit] = useState(goal?.unit ?? "");
  const [due, setDue] = useState(goal?.due ?? "");
  const [color, setColor] = useState(goal?.color ?? PALETTE[3]);
  const [sourceKind, setSourceKind] = useState<GoalSource["kind"] | "">(goal?.source?.kind ?? "");
  const [refId, setRefId] = useState(goal?.source?.refId ?? "");
  const [sinking, setSinking] = useState(!!goal?.sinking);
  const budget = useStore((s) => s.budget);
  const n = Number(target);
  const valid = title.trim() && Number.isFinite(n) && n > 0 && (sourceKind === "" || sourceKind === "netWorth" || refId !== "");
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={goal ? t("goals.edit") : t("goals.new")}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          const source: GoalSource | undefined = !sourceKind ? undefined : sourceKind === "netWorth" ? { kind: "netWorth" } : { kind: sourceKind, refId };
          const input = { title: title.trim(), why: why.trim() || undefined, target: n, unit: unit.trim(), due: due || undefined, color, source, sinking };
          if (goal) updateGoal(goal.id, input);
          else addGoal(input);
          onClose();
        }}
      >
        <Field label={t("goals.title")}>
          <Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("goals.titlePlaceholder")} />
        </Field>
        <Field label={t("goals.why")}>
          <Textarea rows={2} value={why} onChange={(e) => setWhy(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label={t("goals.target")}>
            <Input type="number" min={1} inputMode="numeric" value={target} onChange={(e) => setTarget(e.target.value)} />
          </Field>
          <Field label={t("goals.unit")}>
            <Input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder={t("goals.unitPlaceholder")} />
          </Field>
          <Field label={t("goals.due")} className="col-span-2 sm:col-span-1">
            <CalendarPicker value={due} onChange={setDue} />
          </Field>
        </div>
        <Field label={t("goals.source")}>
          <Select
            aria-label={t("goals.source")}
            value={sourceKind}
            onChange={(e) => {
              const kind = e.target.value as GoalSource["kind"] | "";
              setSourceKind(kind);
              setRefId("");
              if (kind && !unit.trim()) setUnit(budget.currency);
            }}
          >
            <option value="">{t("goals.sourceNone")}</option>
            <option value="netWorth">{t("goals.sourceNetWorth")}</option>
            <option value="budgetCategory">{t("goals.sourceCategory")}</option>
            <option value="account">{t("goals.sourceAccount")}</option>
          </Select>
        </Field>
        {sourceKind === "budgetCategory" && (
          <Field label={t("goals.sourceCategory")}>
            <Select aria-label={t("goals.sourceCategory")} value={refId} onChange={(e) => setRefId(e.target.value)}>
              <option value="">—</option>
              {budget.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
        )}
        {sourceKind === "account" && (
          <Field label={t("goals.sourceAccount")}>
            <Select aria-label={t("goals.sourceAccount")} value={refId} onChange={(e) => setRefId(e.target.value)}>
              <option value="">—</option>
              {(budget.accounts ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          </Field>
        )}
        <label className="flex items-center gap-2.5 text-sm">
          <input type="checkbox" checked={sinking} onChange={(e) => setSinking(e.target.checked)} className="size-4 accent-accent" />
          {t("goals.sinkingHint")}
        </label>
        <ColorPicker value={color} onChange={setColor} label={t("common.color")} />
        <Button type="submit" variant="primary" disabled={!valid} className="self-end">
          {t("common.save")}
        </Button>
      </form>
    </Dialog>
  );
}
