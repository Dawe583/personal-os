"use client";

import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState, type FormEvent } from "react";
import { Modal } from "@heroui/react/modal";
import { Input } from "@heroui/react/input";
import { toast } from "sonner";
import { Button } from "@heroui/react/button";
import { ChartLineUp, Desktop, Plus, Trash, Wallet, WarningCircle } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Card, CardHeader, EmptyState, Field, ProgressBar, Stat } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { APPLE_THEME, AppleSegments, AppleSelect, JobFrame, NumberField, minor, numeric, useJobFormat } from "@/features/jobs/ui";
import { ASSET_CATEGORIES, assetCharges, assetExpiries, assetReturn, assetTotalCost, bookValue, instalments, isAssetChargeBooked, validAsset, type Asset, type AssetCharge } from "@/lib/assets";
import { dayKey, diffDays } from "@/lib/dates";
import { useLocale, useT } from "@/lib/i18n";
import { ruleFor } from "@/lib/taxes/rules";
import { useStore } from "@/lib/store";
import { spring } from "@/lib/motion";
import { cn, uid } from "@/lib/utils";
import { JOB_CURRENCIES } from "@/lib/jobs";
import type { DayKey } from "@/lib/types";
import "./assets.css";

const FINANCING_KINDS = ["none", "lease", "loan"] as const;
const fmtDate = (locale: "cs" | "en", key: string) => new Intl.DateTimeFormat(locale === "cs" ? "cs-CZ" : "en-GB", { dateStyle: "medium" }).format(new Date(`${key}T00:00:00`));

function expiryText(t: ReturnType<typeof useT>, locale: "cs" | "en", kind: "warranty" | "insurance", until: DayKey, today: DayKey) {
  const days = diffDays(until, today);
  const date = fmtDate(locale, until);
  if (days < 0) return t(kind === "warranty" ? "assets.warrantyExpiredOn" : "assets.insuranceExpiredOn", { date });
  return `${t(kind === "warranty" ? "assets.due.warranty" : "assets.due.insurance")} ${t("assets.endsOn", { date })}`;
}

type Tab = "list" | "depreciation" | "return";

interface ShareDraft { jobId: string; percent: string }

function AssetForm({ asset, close }: { asset: Asset | undefined; close: () => void }) {
  const t = useT();
  const jobs = useStore((s) => s.jobs);
  const budgetCurrency = useStore((s) => s.budget.currency);
  const [name, setName] = useState(asset?.name ?? "");
  const [category, setCategory] = useState(asset?.category ?? "computer");
  const [purchasedOn, setPurchasedOn] = useState(asset?.purchasedOn ?? dayKey());
  const [price, setPrice] = useState(asset ? String(asset.priceMinor / 100) : "");
  const [currency, setCurrency] = useState(asset?.currency ?? (JOB_CURRENCIES.includes(budgetCurrency as typeof JOB_CURRENCIES[number]) ? budgetCurrency : "CZK"));
  const [supplier, setSupplier] = useState(asset?.supplier ?? "");
  const [serial, setSerial] = useState(asset?.serial ?? "");
  const [warrantyUntil, setWarrantyUntil] = useState(asset?.warrantyUntil ?? "");
  const [insurer, setInsurer] = useState(asset?.insurance?.provider ?? "");
  const [policy, setPolicy] = useState(asset?.insurance?.policy ?? "");
  const [insuranceUntil, setInsuranceUntil] = useState(asset?.insurance?.until ?? "");
  const [financing, setFinancing] = useState<"none" | "lease" | "loan">(asset?.financing?.type ?? "none");
  const [instalment, setInstalment] = useState(asset?.financing ? String(asset.financing.instalmentMinor / 100) : "");
  const [every, setEvery] = useState<"monthly" | "quarterly">(asset?.financing?.every ?? "monthly");
  const [firstOn, setFirstOn] = useState(asset?.financing?.firstOn ?? dayKey());
  const [count, setCount] = useState(asset?.financing ? String(asset.financing.count) : "");
  const [residual, setResidual] = useState(asset?.financing?.residualMinor ? String(asset.financing.residualMinor / 100) : "");
  const [method, setMethod] = useState<"none" | "straight" | "accelerated">(asset?.depreciation?.method ?? "none");
  const [group, setGroup] = useState(String(asset?.depreciation?.group ?? 1));
  const [startYear, setStartYear] = useState(String(asset?.depreciation?.startYear ?? new Date().getFullYear()));
  const [shares, setShares] = useState<ShareDraft[]>(asset?.jobShares.map((s) => ({ jobId: s.jobId, percent: String(s.percent) })) ?? []);
  const [disposedOn, setDisposedOn] = useState(asset?.disposedOn ?? "");
  const [disposal, setDisposal] = useState(asset?.disposalMinor ? String(asset.disposalMinor / 100) : "");

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!insurer.trim() && (policy.trim() || insuranceUntil)) { toast(t("jobs.unknown")); return; }
    const now = new Date().toISOString();
    const next: Asset = {
      id: asset?.id ?? uid(), name: name.trim(), category: category as Asset["category"], purchasedOn: purchasedOn as DayKey,
      priceMinor: minor(price) ?? 0, currency, createdAt: asset?.createdAt ?? now, updatedAt: now,
      ...(supplier.trim() ? { supplier: supplier.trim() } : {}), ...(serial.trim() ? { serial: serial.trim() } : {}),
      ...(warrantyUntil ? { warrantyUntil: warrantyUntil as DayKey } : {}),
      ...(insurer.trim() ? { insurance: { provider: insurer.trim(), ...(policy.trim() ? { policy: policy.trim() } : {}), ...(insuranceUntil ? { until: insuranceUntil as DayKey } : {}), ...(asset?.insurance?.docId ? { docId: asset.insurance.docId } : {}) } } : {}),
      docIds: asset?.docIds ?? [],
      ...(financing !== "none" ? { financing: { type: financing, instalmentMinor: minor(instalment) ?? 0, every, firstOn: firstOn as DayKey, count: Number(count) || 0, ...(minor(residual) ? { residualMinor: minor(residual)! } : {}) } } : {}),
      ...(method !== "none" ? { depreciation: { method, group: Number(group) || 1, startYear: Number(startYear) || new Date().getFullYear() } } : {}),
      jobShares: shares.filter((s) => s.jobId && numeric(s.percent)).map((s) => ({ jobId: s.jobId, percent: Math.min(100, Math.round(numeric(s.percent)!)) })),
      ...(disposedOn ? { disposedOn: disposedOn as DayKey, ...(minor(disposal) !== undefined ? { disposalMinor: minor(disposal)! } : {}) } : {}),
    };
    if (!validAsset(next)) { toast(t("jobs.unknown")); return; }
    useStore.getState().saveAsset(next);
    toast.success(t("assets.saved"));
    close();
  };

  const shareableJobs = jobs.filter((j) => !shares.some((s) => s.jobId === j.id));
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><Desktop /></Modal.Icon><Modal.Heading>{asset ? t("assets.edit") : t("assets.add")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4 overflow-y-auto">
      <Field label={t("assets.name")}><Input autoFocus required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <AppleSelect label={t("assets.category")} value={t(`assets.category.${category}`)} onChange={(v) => setCategory(ASSET_CATEGORIES[ASSET_CATEGORIES.map((c) => t(`assets.category.${c}`)).indexOf(v)] ?? "other")} options={ASSET_CATEGORIES.map((c) => t(`assets.category.${c}`))} />
        <Field label={t("assets.purchasedOn")}><CalendarPicker required value={purchasedOn} onChange={setPurchasedOn} /></Field>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3"><NumberField label={t("assets.price")} value={price} onChange={setPrice} required /><AppleSelect label={t("jobs.currency")} value={currency} onChange={setCurrency} options={JOB_CURRENCIES} /></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("assets.supplier")}><Input maxLength={200} value={supplier} onChange={(e) => setSupplier(e.target.value)} /></Field>
        <Field label={t("assets.serial")}><Input maxLength={100} value={serial} onChange={(e) => setSerial(e.target.value)} /></Field>
      </div>
      <Field label={t("assets.warrantyUntil")}><CalendarPicker value={warrantyUntil} onChange={setWarrantyUntil} /></Field>
      <p className="text-xs font-medium text-fg-muted">{t("assets.insurance")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("assets.insurance.provider")}><Input maxLength={200} value={insurer} onChange={(e) => setInsurer(e.target.value)} /></Field>
        <Field label={t("assets.insurance.policy")}><Input maxLength={100} value={policy} onChange={(e) => setPolicy(e.target.value)} /></Field>
      </div>
      <Field label={t("assets.insurance.until")}><CalendarPicker value={insuranceUntil} onChange={setInsuranceUntil} /></Field>
      <AppleSelect label={t("assets.financing")} value={t(`assets.financing.${financing}`)} onChange={(v) => setFinancing(FINANCING_KINDS[FINANCING_KINDS.map((f) => t(`assets.financing.${f}`)).indexOf(v)] ?? "none")} options={FINANCING_KINDS.map((f) => t(`assets.financing.${f}`))} />
      {financing !== "none" && <>
        <div className="grid gap-3 sm:grid-cols-3">
          <NumberField label={t("assets.instalment")} value={instalment} onChange={setInstalment} required />
          <AppleSelect label={t("assets.every")} value={t(`assets.${every}`)} onChange={(v) => setEvery(v === t("assets.monthly") ? "monthly" : "quarterly")} options={[t("assets.monthly"), t("assets.quarterly")]} />
          <NumberField label={t("assets.count")} value={count} onChange={setCount} step="1" required />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t("assets.firstOn")}><CalendarPicker required value={firstOn} onChange={setFirstOn} /></Field>
          <NumberField label={t("assets.residual")} value={residual} onChange={setResidual} />
        </div>
      </>}
      <AppleSelect label={t("assets.depreciation.method")} value={method === "none" ? "—" : t(`assets.depreciation.${method}`)} onChange={(v) => setMethod(v === "—" ? "none" : v === t("assets.depreciation.straight") ? "straight" : "accelerated")} options={["—", t("assets.depreciation.straight"), t("assets.depreciation.accelerated")]} />
      {method !== "none" && <div className="grid gap-3 sm:grid-cols-2">
        <AppleSelect label={t("assets.depreciation.group")} value={group} onChange={setGroup} options={["1", "2", "3", "4", "5", "6"]} />
        <NumberField label={t("assets.depreciation.startYear")} value={startYear} onChange={setStartYear} step="1" min={1990} max={2100} required />
      </div>}
      {jobs.length > 0 && <>
        <p className="text-xs font-medium text-fg-muted">{t("assets.jobShares")}</p>
        {shares.map((share, i) => <div key={i} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-end gap-3">
          <Field label={t("assets.jobShares.job")}>
            <select className="w-full rounded-xl border border-hairline bg-bg px-3 py-2 text-sm" value={share.jobId} onChange={(e) => setShares(shares.map((s, j) => j === i ? { ...s, jobId: e.target.value } : s))}>
              {jobs.map((j) => <option key={j.id} value={j.id} disabled={shares.some((s, k) => k !== i && s.jobId === j.id)}>{j.title}</option>)}
            </select>
          </Field>
          <NumberField label={t("assets.jobShares.percent")} value={share.percent} onChange={(v) => setShares(shares.map((s, j) => j === i ? { ...s, percent: v } : s))} step="1" min={1} max={100} />
          <Button type="button" variant="tertiary" onPress={() => setShares(shares.filter((_, j) => j !== i))}><Trash /></Button>
        </div>)}
        {shareableJobs.length > 0 && shares.length < 50 && <Button type="button" variant="tertiary" onPress={() => setShares([...shares, { jobId: shareableJobs[0].id, percent: "100" }])}><Plus />{t("assets.jobShares.add")}</Button>}
      </>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("assets.disposedOn")}><CalendarPicker value={disposedOn} onChange={setDisposedOn} /></Field>
        {disposedOn && <NumberField label={t("assets.disposalMinor")} value={disposal} onChange={setDisposal} />}
      </div>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="tertiary" onPress={close}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!name.trim() || !purchasedOn || minor(price) === undefined}>{asset ? t("common.save") : t("assets.add")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function ExpiryBadge({ asset, today }: { asset: Asset; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const ends = assetExpiries([asset], today, 36500);
  if (!ends.length) return null;
  const e = ends[0];
  return <span className="text-xs text-fg-muted">{expiryText(t, locale, e.kind, e.until, today)}</span>;
}

function BookButton({ asset, charge }: { asset: Asset; charge: AssetCharge }) {
  const t = useT();
  const transactions = useStore((s) => s.budget.transactions);
  const currency = useStore((s) => s.budget.currency);
  if (asset.currency !== currency) return null;
  const booked = isAssetChargeBooked(asset, charge, transactions);
  if (booked) return <span className="text-xs text-fg-subtle">{t("assets.booked")}</span>;
  return <Button variant="tertiary" onPress={() => useStore.getState().bookAssetCharge(asset.id, charge.id)}><Wallet />{t("assets.book")} · {charge.date.slice(5)}{charge.kind === "residual" ? ` (${t("assets.residual")})` : ""}</Button>;
}

function AssetBars({ asset, today }: { asset: Asset; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const fmt = useJobFormat();
  const rows: { label: string; detail: string; value: number; color: string }[] = [];
  if (asset.warrantyUntil) {
    const span = Math.max(1, diffDays(asset.warrantyUntil, asset.purchasedOn));
    const left = diffDays(asset.warrantyUntil, today);
    rows.push({ label: t("assets.warrantyUntil"), detail: expiryText(t, locale, "warranty", asset.warrantyUntil, today), value: 1 - left / span, color: left < 0 ? "var(--danger)" : left <= 60 ? "var(--warning)" : "var(--success)" });
  }
  if (asset.financing) {
    const inst = instalments(asset, today);
    rows.push({ label: t("assets.financing"), detail: `${inst.paidCount}/${asset.financing.count} · ${fmt.money(inst.remainingMinor, asset.currency)}`, value: inst.paidCount / Math.max(1, asset.financing.count), color: "var(--accent)" });
  }
  if (!rows.length) return null;
  return <div className="mt-3 grid gap-2.5">
    {rows.map((row) => <div key={row.label} className="grid gap-1">
      <div className="flex items-center justify-between gap-3 text-xs"><span className="text-fg-muted">{row.label}</span><span className="tabular text-fg-subtle">{row.detail}</span></div>
      <ProgressBar label={`${row.label} · ${row.detail}`} value={row.value} color={row.color} />
    </div>)}
  </div>;
}

export function AssetsView() {
  const t = useT();
  const locale = useLocale();
  const fmt = useJobFormat();
  const dateFmt = (key: string) => fmtDate(locale, key);
  const assets = useStore((s) => s.assets);
  const jobs = useStore((s) => s.jobs);
  const transactions = useStore((s) => s.budget.transactions);
  const [tab, setTab] = useState<Tab>("list");
  const [editing, setEditing] = useState<Asset | undefined>();
  const [adding, setAdding] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const today = dayKey();
  const budgetCurrency = useStore((s) => s.budget.currency);
  const totalsByCurrency = useMemo(() => {
    const byCurrency = new Map<string, number>();
    for (const asset of assets) byCurrency.set(asset.currency, (byCurrency.get(asset.currency) ?? 0) + assetTotalCost(asset));
    return [...byCurrency.entries()];
  }, [assets]);
  const primaryTotal = totalsByCurrency.find(([currency]) => currency === budgetCurrency) ?? totalsByCurrency[0];
  const totalTco = primaryTotal ? fmt.money(primaryTotal[1], primaryTotal[0]) : fmt.money(0, budgetCurrency);
  const otherTco = totalsByCurrency.filter((entry) => entry !== primaryTotal).map(([currency, sum]) => fmt.money(sum, currency)).join(" · ");
  const ending = useMemo(() => assetExpiries(assets, today).length, [assets, today]);
  const byId = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);

  return <JobFrame><Page title={t("assets.title")} subtitle={t("jobs.local")} hideActionsOnMobile hideCaptureOnMobile
      mobileActions={<Button isIconOnly variant="primary" aria-label={t("assets.add")} onPress={() => setAdding(true)}><Plus weight="bold" /></Button>}
      actions={<Button variant="primary" onPress={() => setAdding(true)}><Plus />{t("assets.add")}</Button>}>
    <div className="assets-tabs mb-5"><AppleSegments label={t("jobs.tabs")} value={tab} onChange={(v) => setTab(v)} options={[{ value: "list" as Tab, label: t("assets.tab.list") }, { value: "depreciation" as Tab, label: t("assets.tab.depreciation") }, { value: "return" as Tab, label: t("assets.tab.return") }]} /></div>

    {assets.length === 0 ? <EmptyState icon={<Desktop />} title={t("assets.empty")} /> : <>

      {tab === "list" && <>
        <div className="compact-overview mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="assets-overview">
          <Card className="p-3 sm:p-4"><Stat icon={<Desktop weight="duotone" />} label={t("nav.assets")} value={assets.length} sub={t("assets.overview.assetsHint")} wrapSub /></Card>
          <Card className="p-3 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("assets.tco")} value={totalTco} sub={otherTco || t("assets.overview.tcoHint")} wrapSub /></Card>
          <Card className="p-3 sm:p-4"><Stat icon={<WarningCircle weight="duotone" />} label={t("assets.due.title")} value={ending ? <span className="text-danger">{ending}</span> : ending} sub={ending ? t("assets.overview.dueHint") : t("assets.overview.noDueHint")} wrapSub /></Card>
        </div>
        {new Set(assets.map((a) => a.category)).size > 1 && <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label={t("assets.category")}>
          {(["", ...ASSET_CATEGORIES.filter((c) => assets.some((a) => a.category === c))] as const).map((c) => {
            const active = categoryFilter === c;
            return <motion.button key={c || "all"} type="button" aria-pressed={active} onClick={() => setCategoryFilter(c)} whileTap={{ scale: 0.95 }} transition={spring.snappy}
              className={cn("relative inline-flex items-center gap-1.5 rounded-full border border-hairline px-3 py-1 text-xs transition-colors", active ? "text-fg" : "text-fg-muted hover:text-fg")}>
              {active && <motion.span layoutId="asset-category-pill" className="glass-pill absolute inset-0 rounded-full" transition={spring.indicator} />}
              <span className="relative font-medium">{c ? t(`assets.category.${c}`) : t("assets.category.all")}</span>
              <span className="tabular relative">{c ? assets.filter((a) => a.category === c).length : assets.length}</span>
            </motion.button>;
          })}
        </div>}
        <div className="grid gap-6 lg:grid-cols-2">
          <AnimatePresence mode="popLayout" initial={false}>
          {assets.filter((a) => !categoryFilter || a.category === categoryFilter).map((asset) => <Card key={asset.id} layout initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.15 } }} transition={spring.gentle} data-testid="asset-card">
            <CardHeader title={asset.name} icon={<Desktop />} />
            <p className="-mt-3 mb-2 text-xs text-fg-muted">{`${t(`assets.category.${asset.category}`)} · ${dateFmt(asset.purchasedOn)}${asset.disposedOn ? ` · ${t("assets.disposed")}` : ""}`}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="font-semibold">{fmt.money(asset.priceMinor, asset.currency)}</span>
              {asset.supplier && <span className="text-fg-muted">{asset.supplier}</span>}
              <ExpiryBadge asset={asset} today={today} />
            </div>
            <AssetBars asset={asset} today={today} />
            <div className="mt-3 flex flex-wrap gap-2">
              {assetCharges(asset).filter((c: AssetCharge) => c.date <= today && !isAssetChargeBooked(asset, c, transactions)).slice(0, 2).map((c) => <BookButton key={c.id} asset={asset} charge={c} />)}
              <Button variant="tertiary" onPress={() => setEditing(asset)}>{t("assets.edit")}</Button>
              <Button variant="tertiary" onPress={() => { const keep = asset; useStore.getState().deleteAsset(asset.id); toast(t("jobs.removed"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreAsset(keep) } }); }}><Trash />{t("assets.delete")}</Button>
            </div>
          </Card>)}
          </AnimatePresence>
        </div>
      </>}

      {tab === "depreciation" && <div className="grid gap-6">
        {assets.map((asset) => {
          const inst = instalments(asset, today);
          const rules = asset.depreciation ? ruleFor(asset.depreciation.startYear) : undefined;
          const bv = bookValue(asset, rules);
          const startYear = asset.depreciation?.startYear;
          const noRules = asset.depreciation && (!rules?.depreciation || (rules.depreciation && !rules.depreciation.groups.some((g) => g.group === asset.depreciation!.group)));
          return <Card key={asset.id}>
            <CardHeader title={asset.name} action={<span>{`${t("assets.tco")}: ${fmt.money(assetTotalCost(asset), asset.currency)}`}</span>} icon={<Desktop />} />
            {asset.financing && <div className="mt-3">
              <p className="text-sm">{t("assets.instalments.paid", { paid: inst.paidCount, count: asset.financing.count })} · {t("assets.instalments.remaining")}: {fmt.money(inst.remainingMinor, asset.currency)}</p>
              <ul className="mt-2 divide-y divide-hairline text-sm">
                {inst.charges.map((c) => <li key={`${c.kind}-${c.date}`} className="flex items-center justify-between gap-3 py-1.5">
                  <span>{dateFmt(c.date)}{c.kind === "residual" ? ` · ${t("assets.residual")}` : ""}</span>
                  <span className="flex items-center gap-3"><span className="tabular">{fmt.money(c.amountMinor, asset.currency)}</span>{c.date <= today && <BookButton asset={asset} charge={c} />}</span>
                </li>)}
              </ul>
            </div>}
            {asset.depreciation && <div className="mt-4">
              {bv?.belowThreshold && <p className="text-sm text-fg-muted">{t("assets.belowThreshold")}</p>}
              {asset.depreciation && asset.currency !== "CZK" && <p className="text-sm text-fg-muted">{t("assets.depreciationCzk")}</p>}
              {noRules && asset.currency === "CZK" && <p className="text-sm text-fg-muted">{t("assets.noRules", { year: startYear! })}</p>}
              {bv && bv.schedule.length > 0 && <table className="mt-1 w-full text-sm">
                <thead><tr className="text-left text-xs text-fg-muted"><th className="py-1 font-medium">{t("assets.year")}</th><th className="py-1 font-medium">{t("assets.depreciationYear")}</th><th className="py-1 font-medium">{t("assets.bookValue")}</th></tr></thead>
                <tbody>{bv.schedule.map((row) => <tr key={row.year} className="border-t border-hairline"><td className="py-1.5">{row.year}</td><td className="tabular">{fmt.money(row.depreciationMinor, asset.currency)}</td><td className="tabular">{fmt.money(row.bookValueMinor, asset.currency)}</td></tr>)}</tbody>
              </table>}
            </div>}
          </Card>;
        })}
      </div>}

      {tab === "return" && <div className="grid gap-6 lg:grid-cols-2">
        {assets.map((asset) => {
          const r = assetReturn(asset, jobs, today);
          return <Card key={asset.id}>
            <CardHeader title={asset.name} action={<span>{t(`assets.category.${asset.category}`)}</span>} icon={<Desktop />} />
            <div className="compact-overview mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              <Card className="p-3 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("assets.tco")} value={fmt.money(r.costMinor, asset.currency)} wrapLabel /></Card>
              <Card className="p-3 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("assets.recovered")} value={fmt.money(r.recoveredMinor, asset.currency)} wrapLabel /></Card>
              <Card className="col-span-2 p-3 sm:col-span-1 sm:p-4"><Stat icon={<ChartLineUp weight="duotone" />} label={t("assets.returnPercent")} value={fmt.percent(r.percent)} wrapLabel /></Card>
            </div>
            {r.costMinor > 0 && <ProgressBar className="mt-3" color={r.recoveredMinor >= r.costMinor ? "var(--success)" : "var(--accent)"} label={`${t("assets.recovered")} ${fmt.percent(r.percent)}`} value={r.recoveredMinor / r.costMinor} />}
            <div className="mt-3 text-sm text-fg-muted">
              {r.paybackOn && <p>{t("assets.payback")}: {dateFmt(r.paybackOn)}</p>}
              {r.unknownShares.map((s) => <p key={s.jobId}>{jobs.find((j) => j.id === s.jobId)?.title ?? s.jobId} — {s.percent} % · {t("assets.unknown")}</p>)}
            </div>
          </Card>;
        })}
      </div>}
    </>}

    <Modal isOpen={adding} onOpenChange={setAdding}><Modal.Backdrop className={APPLE_THEME}><Modal.Container><AssetForm close={() => setAdding(false)} asset={undefined} /></Modal.Container></Modal.Backdrop></Modal>
    <Modal isOpen={!!editing} onOpenChange={(open) => { if (!open) setEditing(undefined); }}><Modal.Backdrop className={APPLE_THEME}><Modal.Container>{editing && <AssetForm close={() => setEditing(undefined)} asset={byId.get(editing.id) ?? editing} />}</Modal.Container></Modal.Backdrop></Modal>
  </Page></JobFrame>;
}
