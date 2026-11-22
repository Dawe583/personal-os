import type { Locale } from "./types";

export type LaunchResult = "pending" | "passed" | "failed" | "waived";
export interface LaunchCheck {
  id: string;
  title: string;
  instruction: string;
  result: LaunchResult;
  note: string;
  evidenceUrl: string;
  exceptionReason: string;
  checkedAt?: string;
  taskId?: string;
}
export interface LaunchRun {
  id: string;
  title: string;
  client: string;
  jobId?: string;
  template: { id: string; version: number; title: string };
  checks: LaunchCheck[];
  createdAt: string;
  updatedAt: string;
  handedOverAt?: string;
}
export const MAX_LAUNCHES = 1000;
export const LAUNCH_TEMPLATE_VERSION = 1;

/** Snapshot the procedure into every run: later releases never rewrite evidence. */
export function websiteLaunchChecks(locale: Locale): LaunchCheck[] {
  const cs = locale === "cs";
  return [
    ["form", cs ? "Kontaktní formulář" : "Contact form", cs ? "Odešli zkušební zprávu a ověř její doručení i potvrzení návštěvníkovi." : "Send a test message and verify delivery and the visitor confirmation."],
    ["analytics", cs ? "Analytika a souhlas" : "Analytics & consent", cs ? "Ověř měření a chování před souhlasem, po souhlasu i po jeho odmítnutí." : "Verify measurement before consent, after consent and after rejecting it."],
    ["content", cs ? "Obsah a mobilní zobrazení" : "Content & mobile layout", cs ? "Zkontroluj finální texty, obrázky, navigaci a čitelnost na telefonu." : "Check final copy, images, navigation and readability on a phone."],
    ["links", cs ? "Předávací odkazy" : "Handover links", cs ? "Ověř odkazy na hotový web a dokumentaci i přístup klienta. Hesla sem neukládej." : "Verify the finished website and documentation links and client access. Do not store passwords here."],
  ].map(([id, title, instruction]) => ({ id, title, instruction, result: "pending", note: "", evidenceUrl: "", exceptionReason: "" }));
}

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 4000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const nonempty = (v: unknown, max = 200) => text(v, max) && !!v.trim();
const stamp = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
export function safeEvidenceUrl(value: unknown): value is string {
  if (!text(value, 2000)) return false;
  if (!value) return true;
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password;
  } catch { return false; }
}
export function validLaunchCheck(v: unknown): v is LaunchCheck {
  if (!obj(v) || !nonempty(v.id, 100) || !nonempty(v.title) || !nonempty(v.instruction, 2000)
    || !text(v.note) || !safeEvidenceUrl(v.evidenceUrl) || !text(v.exceptionReason)
    || (v.taskId !== undefined && !nonempty(v.taskId, 100))) return false;
  if (v.result === "pending") return v.checkedAt === undefined && !v.note && !v.evidenceUrl && !v.exceptionReason;
  if (!stamp(v.checkedAt)) return false;
  if (v.result === "passed") return (!!v.note.trim() || !!v.evidenceUrl) && !v.exceptionReason;
  if (v.result === "failed") return !!v.note.trim() && !v.exceptionReason;
  return v.result === "waived" && !!v.exceptionReason.trim();
}
export function launchBlockers(run: LaunchRun): LaunchCheck[] {
  return run.checks.filter((c) => c.result === "pending" || c.result === "failed");
}
export function validLaunch(v: unknown): v is LaunchRun {
  return obj(v) && nonempty(v.id, 100) && nonempty(v.title) && nonempty(v.client)
    && (v.jobId === undefined || nonempty(v.jobId, 100))
    && obj(v.template) && nonempty(v.template.id, 100) && nonempty(v.template.title)
    && Number.isSafeInteger(v.template.version) && (v.template.version as number) > 0
    && Array.isArray(v.checks) && v.checks.length > 0 && v.checks.length <= 100
    && v.checks.every(validLaunchCheck) && new Set(v.checks.map((c) => c.id)).size === v.checks.length
    && stamp(v.createdAt) && stamp(v.updatedAt)
    && (v.handedOverAt === undefined || (stamp(v.handedOverAt) && launchBlockers(v as unknown as LaunchRun).length === 0));
}

export type LaunchAssessment = Pick<LaunchCheck, "result" | "note" | "evidenceUrl" | "exceptionReason">;
export function assessLaunch(run: LaunchRun, checkId: string, input: LaunchAssessment, now: string): LaunchRun {
  if (run.handedOverAt) return run;
  const next: LaunchRun = { ...run, updatedAt: now, checks: run.checks.map((c) => c.id !== checkId ? c : {
    ...c, result: input.result,
    note: input.result === "pending" ? "" : input.note.trim(),
    evidenceUrl: input.result === "pending" ? "" : input.evidenceUrl.trim(),
    exceptionReason: input.result === "waived" ? input.exceptionReason.trim() : "",
    checkedAt: input.result === "pending" ? undefined : now,
  }) };
  return validLaunch(next) ? next : run;
}

/** Explicit allowlist. Internal evidence, notes, exception reasons and task links stay private. */
export function launchClientSummary(run: LaunchRun, locale: Locale): string | undefined {
  if (!validLaunch(run) || launchBlockers(run).length) return;
  const cs = locale === "cs";
  const dates = new Intl.DateTimeFormat(cs ? "cs-CZ" : "en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "longOffset" });
  const date = (iso: string) => dates.format(new Date(iso));
  return [cs ? "Souhrn spuštění a předání" : "Launch & handover summary", run.title, run.client, "",
    `${run.template.title} · v${run.template.version}`,
    `${cs ? "Založeno" : "Started"}: ${date(run.createdAt)}`,
    ...run.checks.map((c) => `${c.result === "passed" ? (cs ? "Prošlo" : "Passed") : (cs ? "Přijatá výjimka" : "Accepted exception")}: ${c.title} (${date(c.checkedAt!)})`),
    ...(run.handedOverAt ? [`${cs ? "Označeno jako předané" : "Marked as handed over"}: ${date(run.handedOverAt)}`] : []),
    "", cs ? "Ruční záznam kontrol, nikoli podpis ani potvrzení převzetí klientem." : "Manual check record, not a signature or proof of client acceptance."].join("\n");
}
