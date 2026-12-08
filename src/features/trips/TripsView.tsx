"use client";

import { Input } from "@heroui/react/input";
import { Modal } from "@heroui/react/modal";
import { AnimatePresence, motion } from "motion/react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import Link from "next/link";
import { Car, DownloadSimple, Gauge, PencilSimple, Plus, Trash, Wallet } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, EmptyState, Field, ProgressBar, Stat, Stagger } from "@/components/ui/primitives";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { APPLE_THEME, AppleSelect, numeric, useJobFormat } from "@/features/jobs/ui";
import { toCsv, downloadCsv } from "@/lib/csv";
import { formatDayMonth, formatMonth, formatNumber } from "@/lib/format";
import { useLocale, useT, plural } from "@/lib/i18n";
import { press, spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useToday } from "@/lib/hooks";
import { useStore } from "@/lib/store";
import { ruleFor } from "@/lib/taxes/rules";
import { businessShare, exportLogbook, suggestRoute, tripMonths, tripYears, VEHICLE_FUELS, TRIP_PURPOSES, yearStats, type Trip, type TripPurpose, type Vehicle, type VehicleFuel } from "@/lib/trips";
import type { DayKey } from "@/lib/types";

const PURPOSE_TONE: Record<TripPurpose, string> = { business: "var(--success)", private: "var(--muted)", commute: "var(--accent)" };

function VehicleDialog({ vehicle, hasTrips, onClose }: { vehicle?: Vehicle; hasTrips?: boolean; onClose: () => void }) {
  const t = useT();
  const assets = useStore((s) => s.assets);
  const saveVehicle = useStore((s) => s.saveVehicle);
  const deleteVehicle = useStore((s) => s.deleteVehicle);
  const [name, setName] = useState(vehicle?.name ?? "");
  const [plate, setPlate] = useState(vehicle?.plate ?? "");
  const [fuel, setFuel] = useState<VehicleFuel>(vehicle?.fuel ?? "petrol");
  const [assetId, setAssetId] = useState(vehicle?.assetId ?? "");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!saveVehicle({ id: vehicle?.id, name: name.trim(), plate: plate.trim() || undefined, fuel, assetId: assetId || undefined })) return;
    toast.success(t("trip.vehicle.saved"));
    onClose();
  };

  return (
    <Modal.Dialog>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4">
        <Modal.CloseTrigger aria-label={t("common.close")} onPress={onClose} />
        <Modal.Header><Modal.Icon><Car /></Modal.Icon><Modal.Heading>{vehicle ? t("trip.vehicle.edit") : t("trip.vehicle.add")}</Modal.Heading></Modal.Header>
        <Modal.Body className="space-y-4">
          <Field label={t("trip.vehicle.name")}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("trip.vehicle.name.ph")} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("trip.vehicle.plate")}><Input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder={t("trip.vehicle.plate.ph")} /></Field>
            <Field label={t("trip.vehicle.fuel")}><AppleSelect label={t("trip.vehicle.fuel")} hideLabel placeholder={t("trip.vehicle.fuel.ph")} value={fuel} onChange={(v) => setFuel(v as VehicleFuel)} options={VEHICLE_FUELS.map((f) => ({ id: f, label: t(`trip.fuel.${f}`) }))} /></Field>
          </div>
          {assets.length > 0 && (
            <Field label={t("exp.asset")}><AppleSelect label={t("exp.asset")} hideLabel placeholder={t("exp.assetPlaceholder")} value={assetId} onChange={setAssetId} options={assets.map((a) => ({ id: a.id, label: a.name }))} /></Field>
          )}
        </Modal.Body>
        <Modal.Footer className="shrink-0 flex-wrap">
          {vehicle && <Button type="button" variant="glass" isDisabled={hasTrips} onPress={() => { deleteVehicle(vehicle.id); toast.success(t("trip.vehicle.deleted")); onClose(); }} aria-label={t("trip.delete")}><Trash /></Button>}
          <Button type="button" variant="glass" onPress={onClose}>{t("trip.cancel")}</Button>
          <Button type="submit" isDisabled={!name.trim()}>{t("trip.save")}</Button>
        </Modal.Footer>
        {hasTrips && <p className="px-1 pb-1 text-xs text-fg-muted">{t("trip.vehicle.hasTrips")}</p>}
      </form>
    </Modal.Dialog>
  );
}

function TripDialog({ trip, onClose, onSaved }: { trip?: Trip; onClose: () => void; onSaved?: (trip: Trip) => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const vehicles = useStore((s) => s.vehicles);
  const trips = useStore((s) => s.trips);
  const jobs = useStore((s) => s.jobs);
  const people = useStore((s) => s.people);
  const saveTrip = useStore((s) => s.saveTrip);
  const [vehicleId, setVehicleId] = useState(trip?.vehicleId ?? vehicles[0]?.id ?? "");
  const [date, setDate] = useState<DayKey | string>(trip?.date ?? today);
  const [from, setFrom] = useState(trip?.from ?? "");
  const [to, setTo] = useState(trip?.to ?? "");
  const [km, setKm] = useState(trip ? String(trip.km) : "");
  const [odoFrom, setOdoFrom] = useState(trip?.odometerStart !== undefined ? String(trip.odometerStart) : "");
  const [odoTo, setOdoTo] = useState(trip?.odometerEnd !== undefined ? String(trip.odometerEnd) : "");
  const [purpose, setPurpose] = useState<TripPurpose>(trip?.purpose ?? "business");
  const [jobId, setJobId] = useState(trip?.jobId ?? "");
  const [clientId, setClientId] = useState(trip?.clientId ?? "");
  const [note, setNote] = useState(trip?.note ?? "");

  const odoDelta = (() => {
    const a = numeric(odoFrom);
    const b = numeric(odoTo);
    return a !== undefined && b !== undefined && b > a ? Math.round(b - a) : undefined;
  })();
  const effectiveKm = odoDelta ?? (km.trim() ? Math.round(numeric(km) ?? 0) : undefined);
  const suggestion = suggestRoute(trips.filter((x) => x.id !== trip?.id), from, to, 1)[0];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveKm || effectiveKm <= 0) return;
    const next = saveTrip({
      id: trip?.id, vehicleId, date: date as DayKey, from: from.trim(), to: to.trim(),
      km: effectiveKm,
      odometerStart: odoFrom.trim() ? Math.round(numeric(odoFrom)!) : undefined,
      odometerEnd: odoTo.trim() ? Math.round(numeric(odoTo)!) : undefined,
      purpose, jobId: jobId || undefined, clientId: clientId || undefined, note: note.trim() || undefined,
    });
    if (!next) return;
    toast.success(t("trip.saved"));
    onSaved?.(next);
    onClose();
  };

  const useSuggestion = () => {
    if (!suggestion) return;
    setFrom(suggestion.from);
    setTo(suggestion.to);
    setKm(String(suggestion.km));
    setOdoFrom(""); setOdoTo("");
  };

  return (
    <Modal.Dialog>
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-4" data-testid="trip-dialog">
        <Modal.CloseTrigger aria-label={t("common.close")} onPress={onClose} />
        <Modal.Header><Modal.Icon><Car /></Modal.Icon><Modal.Heading>{trip ? t("trip.edit") : t("trip.add")}</Modal.Heading></Modal.Header>
        <Modal.Body className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t("trip.date")}><CalendarPicker value={date} onChange={setDate} /></Field>
            <Field label={t("trip.vehicle")}><AppleSelect label={t("trip.vehicle")} hideLabel placeholder={t("trip.vehicle.ph")} value={vehicleId} onChange={setVehicleId} options={vehicles.map((v) => ({ id: v.id, label: v.name }))} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("trip.from")}><Input value={from} onChange={(e) => setFrom(e.target.value)} placeholder={t("trip.from.ph")} required /></Field>
            <Field label={t("trip.to")}><Input value={to} onChange={(e) => setTo(e.target.value)} placeholder={t("trip.to.ph")} required /></Field>
          </div>
          {suggestion && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fill px-3 py-2 text-xs text-fg-muted" data-testid="trip-suggestion">
              <span className="min-w-0 truncate">{t("trip.suggest")}: {suggestion.from} → {suggestion.to} · {formatNumber(locale, suggestion.km)} km</span>
              <Button type="button" size="sm" variant="glass" onPress={useSuggestion}>{t("trip.suggest.use")}</Button>
            </div>
          )}
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("trip.km")}><Input value={odoDelta !== undefined ? String(odoDelta) : km} onChange={(e) => setKm(e.target.value)} inputMode="numeric" disabled={odoDelta !== undefined} required={odoDelta === undefined} /></Field>
            <Field label={t("trip.odometer.from")}><Input value={odoFrom} onChange={(e) => setOdoFrom(e.target.value)} inputMode="numeric" /></Field>
            <Field label={t("trip.odometer.to")}><Input value={odoTo} onChange={(e) => setOdoTo(e.target.value)} inputMode="numeric" /></Field>
          </div>
          <Field label={t("trip.purpose")}><AppleSelect label={t("trip.purpose")} hideLabel placeholder={t("trip.purpose.ph")} value={purpose} onChange={(v) => setPurpose(v as TripPurpose)} options={TRIP_PURPOSES.map((p) => ({ id: p, label: t(`trip.purpose.${p}`) }))} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("trip.job")}><AppleSelect label={t("trip.job")} hideLabel placeholder={t("trip.job.ph")} value={jobId} onChange={setJobId} options={jobs.map((j) => ({ id: j.id, label: `${j.client} · ${j.title}` }))} /></Field>
            <Field label={t("ctr.client")}><AppleSelect label={t("ctr.client")} hideLabel placeholder={t("ctr.client.ph")} value={clientId} onChange={setClientId} options={people.map((p) => ({ id: p.id, label: p.name }))} /></Field>
          </div>
          <Field label={t("trip.note")}><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("trip.note.ph")} /></Field>
        </Modal.Body>
        <Modal.Footer className="shrink-0 flex-wrap"><Button type="button" variant="glass" onPress={onClose}>{t("trip.cancel")}</Button><Button type="submit" isDisabled={!vehicleId || !date || !from.trim() || !to.trim() || !effectiveKm || effectiveKm <= 0}>{t("trip.save")}</Button></Modal.Footer>
      </form>
    </Modal.Dialog>
  );
}

export function TripsView() {
  const t = useT();
  const locale = useLocale();
  const fmt = useJobFormat();
  const today = useToday();
  const vehicles = useStore((s) => s.vehicles);
  const trips = useStore((s) => s.trips);
  const jobs = useStore((s) => s.jobs);
  const people = useStore((s) => s.people);
  const deleteTrip = useStore((s) => s.deleteTrip);
  const restoreTrip = useStore((s) => s.restoreTrip);
  const [tripDialog, setTripDialog] = useState<Trip | "new" | null>(null);
  const [vehicleDialog, setVehicleDialog] = useState<Vehicle | "new" | null>(null);
  const months = tripMonths(trips);
  const [month, setMonth] = useState(months[0] ?? today.slice(0, 7));
  const [vehicleFilter, setVehicleFilter] = useState("");
  const [purposeFilter, setPurposeFilter] = useState<TripPurpose | "">("");
  const [year, setYear] = useState(tripYears(trips)[0] ?? Number(today.slice(0, 4)));
  const mileage = ruleFor(year)?.mileage;

  const monthTrips = trips.filter((tr) => tr.date.startsWith(`${month}-`) && (!vehicleFilter || tr.vehicleId === vehicleFilter));
  const kmByPurpose = TRIP_PURPOSES.map((p) => ({ p, km: monthTrips.filter((tr) => tr.purpose === p).reduce((a, tr) => a + tr.km, 0) }));
  const monthKm = kmByPurpose.reduce((a, x) => a + x.km, 0);
  const shownTrips = purposeFilter ? monthTrips.filter((tr) => tr.purpose === purposeFilter) : monthTrips;
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));
  const stats = yearStats(trips, vehicles, mileage, year);
  const totalDeduct = deductionTotal(stats);

  const shareFor = (v: Vehicle) => businessShare(trips, v.id, { from: `${year}-01-01`, to: `${year}-12-31` });
  const jobLabel = (tr: Trip) => {
    const job = tr.jobId && jobs.find((j) => j.id === tr.jobId);
    if (job) return job.title;
    return tr.clientId ? people.find((p) => p.id === tr.clientId)?.name : undefined;
  };

  const exportCsv = () => {
    downloadCsv(`kniha-jizd-${vehicleFilter || "vse"}-${month}.csv`, toCsv(exportLogbook(monthTrips, vehicles)));
    toast.success(t("trip.export.done"));
  };

  const remove = (tr: Trip) => {
    deleteTrip(tr.id);
    toast.success(t("trip.deleted"), { action: { label: t("trip.undo"), onClick: () => restoreTrip(tr) } });
  };
  const totalKm = stats.reduce((a, s) => a + s.totalKm, 0);
  const businessKm = stats.reduce((a, s) => a + s.businessKm, 0);
  const tripCount = stats.reduce((a, s) => a + s.trips, 0);
  const businessShareValue = totalKm ? Math.round((businessKm / totalKm) * 1000) / 10 : 0;

  return (
    <Page
      title={t("trip.title")}
      subtitle={t("trip.sub")}
      hideActionsOnMobile
      hideCaptureOnMobile
      actions={<div className="flex gap-2"><Button variant="glass" onPress={exportCsv} isDisabled={monthTrips.length === 0}><DownloadSimple />{t("trip.export")}</Button><Button onPress={() => setTripDialog("new")} isDisabled={vehicles.length === 0}><Plus />{t("trip.add")}</Button></div>}
      mobileActions={<>
        <Button isIconOnly variant="glass" aria-label={t("trip.export")} onPress={exportCsv} isDisabled={monthTrips.length === 0}><DownloadSimple /></Button>
        <Button isIconOnly variant="primary" aria-label={t("trip.add")} onPress={() => setTripDialog("new")} isDisabled={vehicles.length === 0}><Plus weight="bold" /></Button>
      </>}
    >
      <Stagger>
        {stats.length > 0 && (
          <div className="compact-overview grid grid-cols-2 gap-3 sm:grid-cols-3" data-testid="trips-year-overview">
            <Card className="p-3 sm:p-4"><Stat icon={<Car weight="duotone" />} label={t("trip.totalKm")} value={formatNumber(locale, totalKm)} sub={`${tripCount} ${plural(locale, tripCount, [t("trip.count.one"), t("trip.count.few"), t("trip.count.many")])}`} wrapSub /></Card>
            <Card className="p-3 sm:p-4"><Stat icon={<Gauge weight="duotone" />} label={t("trip.businessKm")} value={formatNumber(locale, businessKm)} sub={fmt.percent(businessShareValue)} wrapSub /></Card>
            {totalDeduct !== undefined && <Card className="col-span-2 p-3 sm:col-span-1 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={t("trip.deduction")} value={fmt.money(totalDeduct, "CZK")} sub={String(year)} wrapSub /></Card>}
          </div>
        )}
        <Card>
          <CardHeader title={t("trip.vehicles")} icon={<Car size={18} />} action={<Button size="sm" variant="glass" onPress={() => setVehicleDialog("new")}><Plus />{t("trip.vehicle.add")}</Button>} />
          {vehicles.length === 0 && <p className="text-sm text-fg-muted">{t("trip.vehicle.none")}</p>}
          <div className="flex flex-wrap gap-2">
            {vehicles.map((v) => (
              <motion.button key={v.id} type="button" {...press} onClick={() => setVehicleDialog(v)} className="flex items-start gap-2 rounded-xl border border-hairline px-3 py-2 text-left text-sm transition-colors hover:bg-fill" data-testid={`vehicle-${v.id}`}>
                <Car className="mt-0.5 size-4 shrink-0 text-fg-muted" />
                <span className="flex min-w-0 flex-col gap-1">
                  <span className="flex items-center gap-1.5 font-medium">{v.name}<PencilSimple className="size-3.5 shrink-0 text-fg-subtle" /></span>
                  <span className="flex flex-wrap items-center gap-2">
                    {v.plate && <span className="whitespace-nowrap text-fg-muted">{v.plate}</span>}
                    <Badge>{t(`trip.fuel.${v.fuel}`)}</Badge>
                    <Badge color="var(--success)">{fmt.percent(shareFor(v))}</Badge>
                  </span>
                </span>
              </motion.button>
            ))}
          </div>
        </Card>

        <Card>
          <CardHeader title={t("trip.year")} icon={<Car size={18} />} action={<AppleSelect label={t("trip.year")} hideLabel placeholder={String(year)} value={String(year)} onChange={(v) => setYear(Number(v))} options={(tripYears(trips).length ? tripYears(trips) : [year]).map((y) => String(y))} />} />
          {stats.length === 0 && <p className="text-sm text-fg-muted">{t("trip.logbook.empty")}</p>}
          {stats.map((s) => (
            <div key={s.vehicle.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline py-2 last:border-0">
              <span className="text-sm font-medium">{s.vehicle.name}</span>
              <div className="flex flex-wrap gap-2">
                <Badge>{s.trips} {plural(locale, s.trips, [t("trip.count.one"), t("trip.count.few"), t("trip.count.many")])}</Badge>
                <Badge>{formatNumber(locale, s.businessKm)} / {formatNumber(locale, s.totalKm)} km</Badge>
                <Badge color="var(--success)">{fmt.percent(s.share)}</Badge>
                {s.deductMinor !== undefined && <Badge color="var(--accent)">{fmt.money(s.deductMinor, "CZK")}</Badge>}
              </div>
              <ProgressBar className="basis-full" color="var(--success)" label={`${s.vehicle.name} · ${t("trip.businessKm")} ${fmt.percent(s.share)}`} value={s.share / 100} />
            </div>
          ))}
          {mileage === undefined && stats.length > 0 && <p className="mt-2 text-xs text-fg-muted">{t("trip.noRules", { year })}</p>}
        </Card>

        <Card>
          <CardHeader
            title={t("trip.logbook")}
            icon={<Car size={18} />}
            action={
              <div className="flex flex-wrap gap-2">
                <AppleSelect label={t("trip.vehicle")} hideLabel placeholder={t("trip.vehicle.all")} value={vehicleFilter} onChange={setVehicleFilter} options={[{ id: "", label: t("trip.vehicle.all") }, ...vehicles.map((v) => ({ id: v.id, label: v.name }))]} />
                <AppleSelect label={t("trip.month")} hideLabel placeholder={t("trip.month.all")} value={month} onChange={setMonth} options={(months.length ? months : [month]).map((m) => ({ id: m, label: formatMonth(locale, m) }))} />
              </div>
            }
          />
          {monthKm > 0 && (
            <div className="mb-3" data-testid="trip-purpose-split">
              <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full bg-fill">
                {kmByPurpose.filter((x) => x.km > 0).map(({ p, km }) => (
                  <motion.span key={p} className="h-full" style={{ background: PURPOSE_TONE[p] }} initial={false} animate={{ flexGrow: km, opacity: purposeFilter && purposeFilter !== p ? 0.3 : 1 }} transition={spring.gentle} />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={t("trip.purpose")}>
                {kmByPurpose.map(({ p, km }) => {
                  const active = purposeFilter === p;
                  return (
                    <motion.button key={p} type="button" aria-pressed={active} disabled={km === 0} onClick={() => setPurposeFilter(active ? "" : p)} whileTap={{ scale: 0.95 }} transition={spring.snappy}
                      className={cn("relative inline-flex items-center gap-1.5 rounded-full border border-hairline px-2.5 py-1 text-xs transition-colors disabled:opacity-40", active ? "text-fg" : "text-fg-muted hover:text-fg")}>
                      {active && <motion.span layoutId="trip-purpose-pill" className="glass-pill absolute inset-0 rounded-full" transition={spring.indicator} />}
                      <span aria-hidden className="relative size-2 rounded-full" style={{ background: PURPOSE_TONE[p] }} />
                      <span className="relative font-medium">{t(`trip.purpose.${p}`)}</span>
                      <span className="tabular relative">{formatNumber(locale, km)} km</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>
          )}
          {monthTrips.length === 0 && <EmptyState icon={<Car size={28} />} title={t("trip.logbook.empty")} hint={vehicles.length === 0 ? t("trip.vehicle.none") : t("trip.logbook.emptySub")} action={vehicles.length > 0 ? <Button onPress={() => setTripDialog("new")}><Plus />{t("trip.add")}</Button> : undefined} />}
          <AnimatePresence mode="popLayout" initial={false}>
          {shownTrips.map((tr) => {
            const vehicle = vehicleById.get(tr.vehicleId);
            const linked = jobLabel(tr);
            return (
              <motion.div key={tr.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: -12, transition: { duration: 0.15 } }} transition={spring.gentle} className="flex flex-col items-stretch justify-between gap-3 border-b border-hairline py-3 last:border-0 sm:flex-row sm:items-center" data-testid={`trip-${tr.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-sm font-medium sm:truncate">{tr.from} → {tr.to}</p>
                  <p className="text-xs text-fg-muted">
                    {formatDayMonth(locale, tr.date)} · {vehicle?.name ?? "?"} · {formatNumber(locale, tr.km)} km
                    {tr.odometerStart !== undefined && tr.odometerEnd !== undefined && ` · ${tr.odometerStart}–${tr.odometerEnd}`}
                    {linked && <> · <Link href={tr.jobId ? `/jobs?job=${encodeURIComponent(tr.jobId)}` : "/people"} className="text-accent-text underline">{linked}</Link></>}
                    {tr.note && ` · ${tr.note}`}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge color={PURPOSE_TONE[tr.purpose]}>{t(`trip.purpose.${tr.purpose}`)}</Badge>
                  <Button size="sm" variant="glass" onPress={() => setTripDialog(tr)}>{t("trip.edit")}</Button>
                  <Button size="sm" variant="glass" onPress={() => remove(tr)} aria-label={t("trip.delete")}><Trash /></Button>
                </div>
              </motion.div>
            );
          })}
          </AnimatePresence>
        </Card>
      </Stagger>
      <Modal isOpen={tripDialog !== null} onOpenChange={(open) => { if (!open) setTripDialog(null); }}>
        <Modal.Backdrop className={APPLE_THEME}><Modal.Container>{tripDialog && <TripDialog trip={tripDialog === "new" ? undefined : tripDialog} onClose={() => setTripDialog(null)} onSaved={(tr) => setMonth(tr.date.slice(0, 7))} />}</Modal.Container></Modal.Backdrop>
      </Modal>
      <Modal isOpen={vehicleDialog !== null} onOpenChange={(open) => { if (!open) setVehicleDialog(null); }}>
        <Modal.Backdrop className={APPLE_THEME}><Modal.Container>{vehicleDialog && <VehicleDialog vehicle={vehicleDialog === "new" ? undefined : vehicleDialog} hasTrips={vehicleDialog !== "new" && trips.some((tr) => tr.vehicleId === vehicleDialog?.id)} onClose={() => setVehicleDialog(null)} />}</Modal.Container></Modal.Backdrop>
      </Modal>
    </Page>
  );
}

function deductionTotal(stats: ReturnType<typeof yearStats>): number | undefined {
  const values = stats.map((s) => s.deductMinor);
  if (values.some((v) => v === undefined)) return undefined;
  return values.reduce((a: number, b) => a + (b ?? 0), 0);
}
