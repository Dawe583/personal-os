"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@heroui/react/button";
import { Checkbox } from "@heroui/react/checkbox";
import { Label } from "@heroui/react/label";
import { ArrowLeft, BedIcon, CheckCircle, DeviceMobile, FileCsv, HeartPulse, ScaleIcon, ShieldCheck, UploadSimple, Watch } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Card, CardHeader, Segmented } from "@/components/ui/primitives";
import { InvoiceSelect } from "@/features/invoices/controls";

import { CalendarPicker } from "@/components/ui/calendar-picker";
import { formatNumber, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { ColumnMap } from "@/lib/types";
import { MAX_HEALTH_FILE, type HealthImport, type HealthImportErrorCode, type HealthImportSource, type ImportSummary } from "./import";
import type { NeedsMapping } from "./csv-import";
import { mergeHealthImport } from "./health-import-merge";
import "./health-import.css";

const SOURCE_COPY = {
  apple: {
    accept: ".zip,.xml,application/zip,application/xml,text/xml",
    hint: "healthImport.fileHint", limits: "healthImport.limits", guide: "healthImport.guide",
    steps: ["healthImport.step1", "healthImport.step2", "healthImport.step3"],
  },
  csv: {
    accept: ".csv,.tsv,.txt,text/csv,text/plain",
    hint: "healthImport.csvHint", limits: "healthImport.csvLimits", guide: "healthImport.watchGuide",
    steps: ["healthImport.watchStep1", "healthImport.watchStep2", "healthImport.watchStep3"],
  },
  huawei: {
    accept: ".json,application/json",
    hint: "healthImport.huaweiHint", limits: "healthImport.huaweiLimits", guide: "healthImport.huaweiGuide",
    steps: ["healthImport.huaweiStep1", "healthImport.huaweiStep2", "healthImport.huaweiStep3"],
  },
} as const;

const HUAWEI_ERRORS = { file: "huaweiFile", format: "huaweiFormat", empty: "huaweiEmpty", size: "huaweiSize" } as const;

function errorMessage(source: HealthImportSource, error: HealthImportErrorCode) {
  if (source === "huawei" && (error === "file" || error === "format" || error === "empty" || error === "size")) {
    return HUAWEI_ERRORS[error];
  }
  return source === "csv" && error === "file" ? "csvFile" : error;
}
type MappingField = keyof ColumnMap;
const MAPPING_FIELDS: MappingField[] = ["date", "sleepStart", "sleepEnd", "weight", "workout", "minutes"];

/** Prefills the mapping from common English/Czech header words; the user still confirms. */
function guessMapping(headers: string[]): ColumnMap {
  const find = (...tests: RegExp[]) => {
    const index = headers.findIndex((h) => tests.some((re) => re.test(h.toLowerCase().normalize("NFD").replace(/\p{M}/gu, ""))));
    return index < 0 ? undefined : index;
  };
  return {
    date: find(/date|datum|den|day/),
    sleepStart: find(/sleep.*(start|begin|from)|zacatek.*spank|spanek.*(zacatek|od)|usnuti/),
    sleepEnd: find(/sleep.*(end|to)|konec.*spank|spanek.*(konec|do)|probuzeni|wake/),
    weight: find(/weight|vaha|hmotnost|kg/),
    workout: find(/workout|activ|aktiv|sport|typ|trenink|cvik|exercise|type|kind|druh/),
    minutes: find(/min|duration|trvani|delka|time/),
  };
}

export function HealthImportView() {
  const t = useT(), locale = useLocale(), today = useToday();
  const existing = useStore((s) => s.health.days);
  const savedMaps = useStore((s) => s.settings.healthImportMaps) ?? {};
  const setSettings = useStore((s) => s.setSettings);
  const [source, setSource] = useState<HealthImportSource>("apple");
  const [data, setData] = useState<HealthImport | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<HealthImportErrorCode | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [replace, setReplace] = useState(false);
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [pending, setPending] = useState<{ file: File; mapping: NeedsMapping } | null>(null);
  const [mapping, setMapping] = useState<ColumnMap>({});
  const [parsedSignature, setParsedSignature] = useState<string | undefined>();
  const [lastFile, setLastFile] = useState<File | null>(null);
  const worker = useRef<Worker | null>(null);
  const input = useRef<HTMLInputElement | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);

  const cancel = () => { worker.current?.terminate(); worker.current = null; setProgress(null); };
  const run = (file: File, map?: ColumnMap, savedOverride?: Record<string, ColumnMap>) => {
    setProgress(0);
    setLastFile(file);
    try {
      const active = new Worker(new URL("./import.worker.ts", import.meta.url));
      worker.current = active;
      active.onmessage = ({ data: message }: MessageEvent<{ progress?: number; result?: HealthImport; signature?: string; needsMapping?: NeedsMapping; error?: HealthImportErrorCode }>) => {
        if (worker.current !== active) return;
        if (message.progress !== undefined) setProgress(message.progress);
        if (message.result) {
          setData(message.result);
          setFrom(message.result.days[0].date); setTo(message.result.days.at(-1)!.date);
          setParsedSignature(message.signature);
          if (pending && map) setSettings({ healthImportMaps: { ...savedMaps, [pending.mapping.signature]: map } });
          setPending(null);
          cancel();
        }
        if (message.needsMapping) {
          const needed = message.needsMapping;
          setPending({ file, mapping: needed });
          setMapping((draft) => ({ ...guessMapping(needed.headers), ...draft }));
          cancel();
        }
        if (message.error) { setError(message.error); cancel(); }
      };
      active.onerror = () => { if (worker.current === active) { setError(source === "apple" ? "xml" : "format"); cancel(); } };
      active.postMessage({ file, today, source, mapping: map, saved: savedOverride ?? savedMaps });
    } catch { setError("file"); cancel(); }
  };
  const read = (file: File) => {
    cancel(); setData(null); setResult(null); setError(null); setPending(null); setMapping({}); setParsedSignature(undefined); setReplace(false);
    if (file.size > MAX_HEALTH_FILE) { setLastFile(null); setError("size"); return; }
    setName(file.name);
    run(file);
  };
  const switchSource = (next: HealthImportSource) => { if (next !== source) { cancel(); setReplace(false); setSource(next); setData(null); setResult(null); setError(null); setPending(null); setMapping({}); setParsedSignature(undefined); setLastFile(null); setName(""); } };
  const copy = SOURCE_COPY[source];
  const options = { from, to, replace: source !== "huawei" && replace };
  const validRange = !!from && !!to && from <= to && to <= today;
  const preview = data && validRange ? mergeHealthImport(existing, data.days, options, "") : null;
  const selected = data?.days.filter((d) => d.date >= from && d.date <= to) ?? [];
  const commit = () => {
    if (!data || !validRange) return;
    // Recompute against the current store, not the potentially stale preview.
    setResult(useStore.getState().importHealth(data.days, options)); setData(null);
  };

  const sleepHalf = (mapping.sleepStart === undefined) !== (mapping.sleepEnd === undefined);
  const workoutHalf = (mapping.workout === undefined) !== (mapping.minutes === undefined);
  const mappingReady = mapping.date !== undefined && !sleepHalf && !workoutHalf
    && (mapping.sleepStart !== undefined || mapping.workout !== undefined || mapping.weight !== undefined);
  const parseMapped = () => { if (pending && mappingReady) { setError(null); setData(null); run(pending.file, mapping); } };
  // A saved layout can hide a wrong assignment behind the skipped mapping card: offer a
  // redo. The saved map stays until a new one parses successfully, so canceling loses
  // nothing; a confirmed mapping overwrites it under the same signature.
  const canRemap = lastFile !== null && source === "csv"
    && ((parsedSignature !== undefined && !!savedMaps[parsedSignature]) || (!!error && Object.keys(savedMaps).length > 0));
  const remap = () => {
    if (!canRemap || !lastFile) return;
    setData(null); setResult(null); setParsedSignature(undefined); setError(null); setReplace(false);
    run(lastFile, undefined, {});
  };

  return (
    <Page title={<span className="break-normal">{t("healthImport.title")}</span>} subtitle={t("healthImport.subtitle")} className="health-import-theme"
      actions={<Link href="/health" className="inline-flex items-center gap-2 rounded-xl border border-hairline px-4 py-2.5 text-sm font-medium hover:bg-fill"><ArrowLeft className="size-4" />{t("nav.health")}</Link>}>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.65fr)_minmax(260px,1fr)]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title={t("healthImport.fileTitle")} icon={<HeartPulse />} />
            <Segmented label={t("healthImport.source")} value={source} onChange={switchSource} className="mb-4 h-auto w-full flex-col items-stretch sm:flex-row [&>button]:h-auto [&>button]:min-w-0 [&>button]:py-2 [&>button]:whitespace-normal"
              options={[
                { value: "apple", label: t("healthImport.tab.apple"), icon: <DeviceMobile /> },
                { value: "huawei", label: t("healthImport.tab.huawei"), icon: <Watch /> },
                { value: "csv", label: t("healthImport.tab.watch"), icon: <FileCsv /> },
              ]} />
            <div className="rounded-2xl border border-dashed border-accent/35 bg-accent/4 px-5 py-7 text-center">
              <span className="mx-auto mb-3 grid size-14 place-items-center rounded-2xl bg-accent/10 text-accent-text"><UploadSimple className="size-7" /></span>
              <h2 className="text-base font-semibold tracking-tight">{t("healthImport.chooseTitle")}</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-fg-muted">{t(copy.hint)}</p>
              <input ref={input} type="file" accept={copy.accept} aria-label={t("healthImport.choose")} aria-hidden="true" className="sr-only" tabIndex={-1}
                onChange={(e) => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file) read(file); }} />
              <Button variant="primary" className="mt-5" onPress={() => input.current?.click()} isDisabled={progress !== null}><UploadSimple />{t("healthImport.choose")}</Button>
              <p className="mt-3 text-xs text-fg-subtle">{t(copy.limits)}</p>
            </div>
            {progress !== null && <div className="mt-4 space-y-3" role="status">
              <p className="text-sm text-fg-muted">{t("healthImport.reading", { progress })}</p>
              <progress className="w-full accent-[var(--accent)]" aria-label={t("healthImport.processing")} value={progress} max={100} />
              <Button variant="tertiary" size="sm" onPress={cancel}>{t("common.cancel")}</Button>
            </div>}
            {error && <div role="alert" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-danger/10 p-3 text-sm text-danger"><span>{t(`healthImport.error.${errorMessage(source, error)}`)}</span>{canRemap && <Button variant="tertiary" size="sm" onPress={remap}>{t("healthImport.map.again")}</Button>}</div>}
          </Card>

          {pending && <Card data-testid="health-import-mapping">
            <CardHeader title={t("healthImport.map.title")} icon={<FileCsv />} />
            <p className="mb-4 text-sm leading-relaxed text-fg-muted">{t("healthImport.map.hint")}</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {MAPPING_FIELDS.map((field) => (
                <InvoiceSelect key={field} label={t(`healthImport.map.${field}`)} placeholder={t("healthImport.map.placeholder")}
                  value={mapping[field] === undefined ? "" : String(mapping[field])}
                  onChange={(value) => setMapping((m) => ({ ...m, [field]: value === "" ? undefined : Number(value) }))}
                  options={[{ id: "", label: t("healthImport.map.none") }, ...pending.mapping.headers.map((h, i) => ({ id: String(i), label: h }))]} />
              ))}
            </div>
            {pending.mapping.sample.length > 0 && <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-80 text-left text-xs">
                <caption className="sr-only">{t("healthImport.map.sample")}</caption>
                <thead className="border-b border-hairline text-fg-subtle"><tr>{pending.mapping.headers.map((h) => <th scope="col" key={h} className="max-w-40 truncate px-2 py-2 font-medium" title={h}>{h}</th>)}</tr></thead>
                <tbody>{pending.mapping.sample.map((row, i) => <tr key={i} className="border-b border-hairline/60">{pending.mapping.headers.map((_, j) => <td key={j} className="max-w-40 truncate px-2 py-2" title={row[j]}>{row[j]}</td>)}</tr>)}</tbody>
              </table>
            </div>}
            {!mappingReady && <p className="mt-3 text-sm text-fg-muted">{t("healthImport.map.required")}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onPress={parseMapped} isDisabled={!mappingReady}>{t("healthImport.map.confirm")}</Button>
              <Button variant="tertiary" onPress={() => { setPending(null); setMapping({}); }}>{t("common.cancel")}</Button>
            </div>
          </Card>}

          {result && <Card className="border-success/25" data-testid="health-import-result">
            <div role="status" className="flex items-start gap-3"><CheckCircle className="mt-0.5 size-6 shrink-0 text-success" /><div>
              <h2 className="font-semibold">{t("healthImport.done")}</h2>
              <p className="mt-1 text-sm text-fg-muted">{t("healthImport.saved", { ...result })}</p>
              <Link href="/health" className="mt-4 inline-block text-sm font-medium text-accent-text underline underline-offset-4">{t("healthImport.view")}</Link>
            </div></div>
          </Card>}

          {data && <Card data-testid="health-import-preview">
            <CardHeader title={t("healthImport.preview")} action={<span className="max-w-52 truncate" title={name}>{name}</span>} />
            <div className="mb-5 grid grid-cols-3 gap-2">
              {[{ icon: BedIcon, label: t("health.sleep"), count: selected.filter((d) => d.sleep !== undefined).length }, { icon: ScaleIcon, label: t("health.weight"), count: selected.filter((d) => d.weight !== undefined).length }, { icon: HeartPulse, label: t("health.workouts"), count: selected.reduce((n, d) => n + d.workouts.length, 0) }].map(({ icon: Icon, label, count }) =>
                <div key={label} className="rounded-2xl bg-fill p-3"><Icon className="mb-2 size-5 text-accent-text" /><p className="tabular text-2xl font-semibold">{formatNumber(locale, count)}</p><p className="mt-1 text-xs text-fg-muted">{label}</p></div>)}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label id="health-import-from-label">{t("healthImport.from")}</Label><CalendarPicker aria-label={t("healthImport.from")} value={from} max={to || today} onChange={setFrom} /></div>
              <div><Label id="health-import-to-label">{t("healthImport.to")}</Label><CalendarPicker aria-label={t("healthImport.to")} value={to} min={from} max={today} onChange={setTo} /></div>
            </div>
            {!validRange && <p role="alert" className="mt-2 text-sm text-danger">{t("healthImport.rangeError")}</p>}
            {source !== "huawei" && <div className="my-4 rounded-xl bg-fill p-3">
              <Checkbox isSelected={replace} onChange={setReplace}>
                <Checkbox.Content><Checkbox.Control><Checkbox.Indicator /></Checkbox.Control><Label>{t("healthImport.replace")}</Label></Checkbox.Content>
              </Checkbox>
              <p className="mt-2 text-xs leading-relaxed text-fg-muted">{t(replace ? "healthImport.replaceHint" : "healthImport.keepHint")}</p>
            </div>}
            <div className="overflow-x-auto">
              <table className="w-full min-w-80 text-left text-sm">
                <caption className="sr-only">{t("healthImport.preview")}</caption>
                <thead className="border-b border-hairline text-xs text-fg-subtle"><tr>{[t("health.date"), t("health.sleep"), t("health.weight"), t("health.activity")].map((h) => <th scope="col" key={h} className="px-2 py-3 font-medium">{h}</th>)}</tr></thead>
                <tbody>{selected.slice(0, 7).map((d) => <tr key={d.date} className="border-b border-hairline/60"><th scope="row" className="px-2 py-3 font-medium">{formatShortDay(locale, d.date)}</th><td className="px-2 py-3">{d.sleep === undefined ? "—" : `${formatNumber(locale, d.sleep, { maximumFractionDigits: 2 })} h`}</td><td className="px-2 py-3">{d.weight === undefined ? "—" : `${formatNumber(locale, d.weight)} kg`}</td><td className="px-2 py-3">{d.workouts.length ? `${d.workouts.reduce((n, w) => n + w.minutes, 0)} min` : "—"}</td></tr>)}</tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-fg-subtle">{t("healthImport.showing", { shown: Math.min(7, selected.length), total: selected.length })}</p>
            <p className="mt-3 text-xs leading-relaxed text-fg-muted">{t("healthImport.sources", { sources: data.sources.join(", ") || "Apple Health" })}</p>
            <p className="mt-2 text-xs text-fg-subtle">{t("healthImport.ignored", { ignored: data.ignored, invalid: data.invalid })}</p>
            <div className="mt-5 border-t border-hairline pt-4">
              <p className="text-sm" aria-live="polite">{preview ? t("healthImport.summary", { ...preview.summary }) : t("healthImport.rangeError")}</p>
              {preview && !preview.summary.days && <p className="mt-2 text-sm text-fg-muted">{t("healthImport.noChanges")}</p>}
              <div className="mt-4 flex flex-wrap gap-2"><Button variant="primary" onPress={commit} isDisabled={!preview?.summary.days}>{t("healthImport.confirm")}</Button><Button variant="tertiary" onPress={() => setData(null)}>{t("common.cancel")}</Button>{canRemap && <Button variant="tertiary" onPress={remap}>{t("healthImport.map.again")}</Button>}</div>
            </div>
          </Card>}
        </div>

        <div className="min-w-0 space-y-5">
          <Card><CardHeader title={t(copy.guide)} /><ol className="space-y-4 text-sm leading-relaxed text-fg-muted">{copy.steps.map((key) => t(key)).map((step, i) => <li key={step} className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-fill text-xs font-semibold text-fg">{i + 1}</span>{step}</li>)}</ol>
            {source === "huawei" && <a href="https://consumer.huawei.com/es/support/content/es-es15919588/" target="_blank" rel="noreferrer" className="mt-5 inline-block text-xs font-medium text-accent-text underline underline-offset-4">{t("healthImport.huaweiSupport")}</a>}
            {source === "apple" && <a href="https://support.apple.com/guide/iphone/share-your-health-data-iph5ede58c3d/ios" target="_blank" rel="noreferrer" className="mt-5 inline-block text-xs font-medium text-accent-text underline underline-offset-4">{t("healthImport.appleGuide")}</a>}
          </Card>
          <Card><CardHeader title={t("healthImport.privacy")} icon={<ShieldCheck />} /><p className="text-sm leading-relaxed text-fg-muted">{t("healthImport.privacyHint")}</p></Card>
          <Card><CardHeader title="Huawei Health" /><p className="text-sm leading-relaxed text-fg-muted">{t("healthImport.huawei")}</p></Card>
        </div>
      </div>
    </Page>
  );
}
