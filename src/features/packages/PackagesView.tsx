"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@heroui/react/button";
import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { TextArea } from "@heroui/react/textarea";
import { Copy, Diamond, PencilSimple, Plus, Trash } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Card, CardHeader, EmptyState, Field, Stat } from "@/components/ui/primitives";
import { packageClientText, packageFromOffers } from "@/lib/service-packages";
import type { ServicePackage } from "@/lib/service-packages";
import { useLocale, useT } from "@/lib/i18n";
import { UpgradeMoment } from "@/features/billing/UpgradeMoment";
import { useStore } from "@/lib/store";
import { uid } from "@/lib/utils";
import { toast } from "sonner";
import { NumberField, APPLE_THEME, useJobFormat } from "@/features/jobs/ui";
import { PackageRateComparison } from "@/features/packages/PackageRateComparison";
import { expertSnapshot } from "@/lib/expert";
import { dayKey } from "@/lib/dates";

function PackageDialog({ pkg, onClose }: { pkg?: ServicePackage; onClose: () => void }) {
  const t = useT();
  const budgetCurrency = useStore((s) => s.budget.currency);
  const [name, setName] = useState(pkg?.name ?? "");
  const [description, setDescription] = useState(pkg?.description ?? "");
  const [currency, setCurrency] = useState(pkg?.currency ?? budgetCurrency);
  const [price, setPrice] = useState(pkg ? String(pkg.priceMinor / 100) : "");
  const [delivery, setDelivery] = useState(pkg ? String(pkg.deliveryDays) : "14");
  const [scope, setScope] = useState(pkg?.scope ?? "");
  const [priceFloor, setPriceFloor] = useState(pkg?.priceFloorMinor !== undefined ? String(pkg.priceFloorMinor / 100) : "");
  const [deliveryChecklist, setDeliveryChecklist] = useState(pkg?.deliveryChecklist?.join("\n") ?? "");
  const [evidenceTemplate, setEvidenceTemplate] = useState(pkg?.evidenceTemplate ?? "");
  const priceMinor = Math.round(Number(price.replace(",", ".")) * 100);
  const floorMinor = priceFloor.trim() ? Math.round(Number(priceFloor.replace(",", ".")) * 100) : undefined;
  const floorInvalid = floorMinor !== undefined && (!Number.isSafeInteger(floorMinor) || floorMinor < 0 || priceMinor < floorMinor);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (floorInvalid) return;
    const saved = useStore.getState().savePackage({
      id: pkg?.id ?? uid(), name, description, currency, priceMinor,
      deliveryDays: Math.max(1, Math.round(Number(delivery) || 14)), scope,
      priceFloorMinor: floorMinor,
      deliveryChecklist: deliveryChecklist.split(/\r?\n/).map((step) => step.trim()).filter(Boolean),
      evidenceTemplate: evidenceTemplate.trim(), sourceOfferIds: pkg?.sourceOfferIds ?? [],
    });
    if (saved) { toast.success(t("pkg.saved")); onClose(); } else toast.error(t("pkg.invalid"));
  };
  return <Modal.Dialog><form onSubmit={submit} className="flex min-h-0 flex-col gap-4">
    <Modal.CloseTrigger aria-label={t("common.close")} />
    <Modal.Header><Modal.Icon><Diamond /></Modal.Icon><Modal.Heading>{pkg ? t("pkg.edit") : t("pkg.new")}</Modal.Heading></Modal.Header>
    <Modal.Body className="space-y-4">
      <Field label={t("pkg.name")}><Input autoFocus required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <Field label={t("pkg.description")}><TextArea rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
      <div className="grid grid-cols-[minmax(0,1fr)_6rem_6rem] gap-3">
        <NumberField label={`${t("pkg.price")} (${currency})`} value={price} onChange={setPrice} max={100000000} required />
        <NumberField label={t("pkg.delivery")} value={delivery} onChange={setDelivery} step="1" min={1} max={3650} required />
        <Field label={t("pkg.currency")}><Input maxLength={3} value={currency} onChange={(e) => setCurrency(e.target.value.toUpperCase())} /></Field>
      </div>
      <Field label={t("pkg.scope")}><TextArea rows={5} maxLength={8000} placeholder={t("pkg.scopeHint")} value={scope} onChange={(e) => setScope(e.target.value)} /></Field>
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-fg-muted">{t("pkg.priceFloor")}</p>
        <p className="text-xs text-fg-subtle">{t("pkg.priceFloorHint")}</p>
        <NumberField label={`${t("pkg.priceFloor")} (${currency})`} value={priceFloor} onChange={setPriceFloor} max={100000000} />
        {floorInvalid && <p role="alert" className="text-xs text-danger">{t("pkg.priceFloorError")}</p>}
      </div>
      <Field label={<>{t("pkg.deliveryChecklist")}<span className="mt-0.5 block font-normal text-fg-subtle">{t("pkg.deliveryChecklistHint")}</span></>}>
        <TextArea aria-label={t("pkg.deliveryChecklist")} rows={4} maxLength={15000} value={deliveryChecklist} onChange={(e) => setDeliveryChecklist(e.target.value)} />
      </Field>
      <Field label={<>{t("pkg.evidenceTemplate")}<span className="mt-0.5 block font-normal text-fg-subtle">{t("pkg.evidenceTemplateHint")}</span></>}>
        <TextArea aria-label={t("pkg.evidenceTemplate")} rows={3} maxLength={4000} value={evidenceTemplate} onChange={(e) => setEvidenceTemplate(e.target.value)} />
      </Field>
    </Modal.Body>
    <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="tertiary" onPress={onClose}>{t("common.cancel")}</Button><Button type="submit" isDisabled={!name.trim() || !(Number(price.replace(",", ".")) > 0) || floorInvalid}>{t("pkg.save")}</Button></Modal.Footer>
  </form></Modal.Dialog>;
}

function SuggestFromOffers() {
  const t = useT();
  const fmt = useFmt();
  const offers = useStore((s) => s.offers);
  const packages = useStore((s) => s.packages);
  const approved = offers.filter((o) => o.status === "approved" && o.work.length > 0);
  const fresh = approved.filter((o) => !packages.some((p) => p.sourceOfferIds.includes(o.id)));
  if (!fresh.length) return null;
  const draft = packageFromOffers(fresh, "", "", 14);
  if (!draft) return null;
  const apply = () => {
    const saved = useStore.getState().savePackage({
      id: uid(),
      name: fresh[0].title,
      description: t("pkg.suggestedNote", { count: String(fresh.length) }),
      currency: draft.currency, priceMinor: draft.priceMinor, deliveryDays: draft.deliveryDays, scope: draft.scope,
      sourceOfferIds: draft.sourceOfferIds,
    });
    if (saved) toast.success(t("pkg.suggestedDone"));
  };
  return <Card className="space-y-3" data-testid="pkg-suggestion">
    <CardHeader title={t("pkg.suggestTitle")} icon={<Diamond />} />
    <p className="text-sm text-fg-muted">{t("pkg.suggestHint", { count: String(fresh.length), name: fresh[0].title })}</p>
    <p className="tabular text-lg font-semibold">{fmt(draft.currency, draft.priceMinor)}</p>
    <div className="flex flex-wrap gap-2"><Button variant="primary" onPress={apply}>{t("pkg.suggestApply")}</Button></div>
  </Card>;
}

function useFmt() {
  const { money } = useJobFormat();
  return (currency: string, minor: number) => money(minor, currency);
}

export function PackagesView() {
  const t = useT();
  const locale = useLocale();
  const fmt = useFmt();
  const packages = useStore((s) => s.packages);
  const offers = useStore((s) => s.offers);
  const jobs = useStore((s) => s.jobs);
  const contracts = useStore((s) => s.contracts);
  const timeEntries = useStore((s) => s.timeEntries);
  const budget = useStore((s) => s.budget);
  const allClientRates = useMemo(() => expertSnapshot({ offers, jobs, contracts, timeEntries, budget }, dayKey()).allClientRates, [offers, jobs, contracts, timeEntries, budget]);
  const [editing, setEditing] = useState<ServicePackage | "new" | null>(null);
  const total = useMemo(() => packages.length, [packages]);
  return (
    <Page title={t("nav.packages")} subtitle={t("pkg.subtitle")} hideActionsOnMobile hideCaptureOnMobile
      mobileActions={<Button isIconOnly variant="primary" aria-label={t("pkg.new")} onPress={() => setEditing("new")}><Plus weight="bold" /></Button>}
      actions={<Button variant="primary" onPress={() => setEditing("new")}><Plus />{t("pkg.new")}</Button>}>
      <div className="compact-overview mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="pkg-overview">
        <Card className="p-3 sm:p-4"><Stat icon={<Diamond weight="duotone" />} label={t("pkg.count")} value={total} sub={t("pkg.countHint")} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<Diamond weight="duotone" />} label={t("pkg.avgPrice")} value={packages.length ? fmt(packages[0].currency, Math.round(packages.reduce((sum, p) => sum + p.priceMinor, 0) / packages.length)) : "—"} wrapSub /></Card>
      </div>
      <UpgradeMoment moment="packages" />
      <SuggestFromOffers />
      {packages.length > 0 && <section className="mt-4" data-testid="pkg-rate-comparisons"><h2 className="mb-3 text-base font-semibold">{t("pkg.rate.catalogTitle")}</h2><div className="grid gap-3 sm:grid-cols-2">{packages.map((pkg) => <Card key={pkg.id} className="min-w-0 p-3"><h3 className="truncate text-sm font-semibold">{pkg.name}</h3><PackageRateComparison sourceOfferIds={pkg.sourceOfferIds} offers={offers} allClientRates={allClientRates} currency={pkg.currency} priceMinor={pkg.priceMinor} priceFloorMinor={(pkg as ServicePackage & { priceFloorMinor?: number }).priceFloorMinor} /></Card>)}</div></section>}
      {packages.length === 0 ? (
        <EmptyState icon={<Diamond weight="duotone" />} title={t("pkg.empty")} hint={t("pkg.emptyHint")} />
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2" data-testid="pkg-list">
          {packages.map((pkg) => (
            <li key={pkg.id}><Card className="flex h-full flex-col gap-2 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="break-words text-sm font-semibold">{pkg.name}</p>
                  {pkg.description && <p className="mt-1 break-words text-xs text-fg-muted">{pkg.description}</p>}</div>
                <div className="flex shrink-0 gap-1">
                  <Button isIconOnly size="sm" variant="tertiary" aria-label={t("pkg.copyText")} onPress={async () => { const text = packageClientText(pkg, locale); try { await navigator.clipboard.writeText(text); toast.success(t("pkg.copied")); } catch { toast.error(t("jobs.copyFailed")); } }}><Copy /></Button>
                  <Button isIconOnly size="sm" variant="tertiary" aria-label={t("pkg.edit")} onPress={() => setEditing(pkg)}><PencilSimple /></Button>
                  <Button isIconOnly size="sm" variant="tertiary" aria-label={t("pkg.delete")} onPress={() => { useStore.getState().deletePackage(pkg.id); toast(t("pkg.deleted"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restorePackage(pkg) } }); }}><Trash /></Button>
                </div>
              </div>
              <p className="tabular text-lg font-semibold">{fmt(pkg.currency, pkg.priceMinor)}</p>
              <p className="text-xs text-fg-muted">{t("pkg.deliveryDays", { count: String(pkg.deliveryDays) })}</p>
              {pkg.scope && <pre className="whitespace-pre-wrap break-words text-xs text-fg-muted">{pkg.scope}</pre>}
              {(pkg.deliveryChecklist?.length || pkg.evidenceTemplate || pkg.priceFloorMinor !== undefined) ? (
                <details className="mt-2 rounded-xl border border-hairline px-3 py-2 text-sm" data-testid="pkg-playbook">
                  <summary className="cursor-pointer font-medium">{t("pkg.playbook")}</summary>
                  {pkg.priceFloorMinor !== undefined && <p className="mt-2 text-xs text-fg-muted">{t("pkg.priceFloor")}: {fmt(pkg.currency, pkg.priceFloorMinor)}</p>}
                  {!!pkg.deliveryChecklist?.length && <div className="mt-2"><p className="text-xs font-medium">{t("pkg.deliveryChecklist")}</p><ol className="mt-1 list-inside list-decimal text-xs text-fg-muted">{pkg.deliveryChecklist.map((step, index) => <li key={`${index}:${step}`}>{step}</li>)}</ol></div>}
                  {pkg.evidenceTemplate && <div className="mt-2"><p className="text-xs font-medium">{t("pkg.evidenceTemplate")}</p><p className="mt-1 whitespace-pre-wrap text-xs text-fg-muted">{pkg.evidenceTemplate}</p></div>}
                </details>
              ) : null}
            </Card></li>
          ))}
        </ul>
      )}
      {editing && (
        <Modal isOpen onOpenChange={(open) => { if (!open) setEditing(null); }}>
          <Modal.Backdrop className={APPLE_THEME}><Modal.Container><PackageDialog pkg={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} /></Modal.Container></Modal.Backdrop>
        </Modal>
      )}
    </Page>
  );
}
