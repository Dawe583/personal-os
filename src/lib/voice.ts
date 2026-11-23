import type { ID, Locale } from "./types";
import { uid } from "./utils";

export const VOICE_KINDS = ["inquiry_reply", "quote_followup", "invoice_reminder", "weekly_report", "handover"] as const;
export type VoiceKind = (typeof VOICE_KINDS)[number];
export type VoiceAddress = "formal" | "informal";
export type VoiceLength = "short" | "medium" | "long";
export type VoiceSampleKind = VoiceKind | "general";

export interface VoiceTemplate {
  body: string;
  locale?: Locale;
  address?: VoiceAddress;
}

export interface VoiceSample {
  id: ID;
  kind: VoiceSampleKind;
  text: string;
  source: "pasted" | "correction";
  createdAt: string;
}

/** The studio's written-down style: one profile, shared by every drafted message. */
export interface VoiceProfile {
  id: "voice";
  locale: Locale;
  address: VoiceAddress;
  greeting?: string;
  signOff?: string;
  length: VoiceLength;
  banned: string[];
  templates: Record<VoiceKind, VoiceTemplate>;
  samples: VoiceSample[];
  updatedAt: string;
}

export const MAX_SAMPLES_PER_KIND = 20;
export const MAX_VOICE_SAMPLES = 200;
export const MAX_BANNED = 50;
export const MAX_BANNED_LEN = 120;
export const MAX_TEMPLATE_BODY = 4000;
export const MAX_SAMPLE_TEXT = 4000;
export const MAX_VOICE_TEXT = 200;

/** Style lint length bands in characters; a draft over its band gets a warning. */
export const LENGTH_LIMITS: Record<VoiceLength, number> = { short: 600, medium: 1500, long: 4000 };

const T = (locale: Locale, cs: string, en: string) => (locale === "cs" ? cs : en);

/** One starter template per kind so drafting works offline before the user writes their own. */
export function defaultTemplates(locale: Locale): Record<VoiceKind, VoiceTemplate> {
  return {
    inquiry_reply: { body: T(locale,
      "{{greeting}}\n\ndíky za zprávu k {{title}}. Mrknu na to a do {{replyBy}} ti pošlu návrh postupu s odhadem ceny.\n\n{{notes}}\n\n{{signOff}}",
      "{{greeting}}\n\nthanks for reaching out about {{title}}. I'll look it over and send you a proposal with a price estimate by {{replyBy}}.\n\n{{notes}}\n\n{{signOff}}") },
    quote_followup: { body: T(locale,
      "{{greeting}}\n\njen se ozývám kvůli nabídce na {{title}}, kterou jsem ti poslal {{sentAt}}. Platí do {{validUntil}} – dej vědět, jestli máš dotazy nebo chceš něco upravit.\n\n{{signOff}}",
      "{{greeting}}\n\nquick follow-up on the quote for {{title}} I sent on {{sentAt}}. It's valid until {{validUntil}} – let me know if you have questions or want anything adjusted.\n\n{{signOff}}") },
    invoice_reminder: { body: T(locale,
      "{{greeting}}\n\nfaktura {{number}} za {{amount}} měla splatnost {{due}}, takže je teď {{daysOverdue}} dní po termínu. Prosím o úhradu, případně mi dej vědět, kdy ji pošlete.\n\n{{signOff}}",
      "{{greeting}}\n\ninvoice {{number}} for {{amount}} was due on {{due}}, so it is now {{daysOverdue}} days overdue. Please arrange payment, or let me know when to expect it.\n\n{{signOff}}") },
    weekly_report: { body: T(locale,
      "{{greeting}}\n\n{{report}}\n\n{{signOff}}",
      "{{greeting}}\n\n{{report}}\n\n{{signOff}}") },
    handover: { body: T(locale,
      "{{greeting}}\n\n{{title}} je předané. Přehled pro tebe připravuju níže – kdykoli se ozvi, kdybys potřeboval doplnit.\n\n{{summary}}\n\n{{signOff}}",
      "{{greeting}}\n\n{{title}} is handed over. Your summary is below – reach out anytime if you need anything added.\n\n{{summary}}\n\n{{signOff}}") },
  };
}

export function defaultVoiceProfile(locale: Locale = "cs", now: string = new Date().toISOString()): VoiceProfile {
  return {
    id: "voice",
    locale,
    address: "informal",
    length: "medium",
    banned: [],
    templates: defaultTemplates(locale),
    samples: [],
    updatedAt: now,
  };
}

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const str = (v: unknown, max = 4000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const iso = (v: unknown): v is string => str(v, 40) && Number.isFinite(Date.parse(v));
const one = <T>(values: readonly T[]) => (v: unknown): v is T => values.includes(v as T);
const opt = (v: unknown, check: (x: unknown) => boolean) => v === undefined || check(v);

function validSample(v: unknown): v is VoiceSample {
  return obj(v) && str(v.id, 100) && !!v.id && one([...VOICE_KINDS, "general"] as const)(v.kind)
    && str(v.text, MAX_SAMPLE_TEXT) && !!v.text.trim()
    && one(["pasted", "correction"] as const)(v.source) && iso(v.createdAt);
}

function validTemplate(v: unknown): v is VoiceTemplate {
  return obj(v) && str(v.body, MAX_TEMPLATE_BODY) && opt(v.locale, one(["cs", "en"] as const)) && opt(v.address, one(["formal", "informal"] as const));
}

/** Shared boundary for backups, the side-domain store and route validation. */
export function validVoiceProfile(v: unknown): v is VoiceProfile {
  if (!obj(v) || v.id !== "voice") return false;
  const kinds = obj(v.templates) && VOICE_KINDS.every((k) => validTemplate((v.templates as Record<string, unknown>)[k]));
  return one(["cs", "en"] as const)(v.locale) && one(["formal", "informal"] as const)(v.address)
    && opt(v.greeting, (s) => str(s, MAX_VOICE_TEXT)) && opt(v.signOff, (s) => str(s, MAX_VOICE_TEXT))
    && one(["short", "medium", "long"] as const)(v.length)
    && Array.isArray(v.banned) && v.banned.length <= MAX_BANNED && v.banned.every((b) => str(b, MAX_BANNED_LEN) && !!b.trim())
    && !!kinds && Array.isArray(v.samples) && v.samples.length <= MAX_VOICE_SAMPLES && v.samples.every(validSample)
    && new Set((v.samples as VoiceSample[]).map((s) => s.id)).size === v.samples.length
    && (v.samples as VoiceSample[]).every((s) => s.kind === "general" || (v.samples as VoiceSample[]).filter((x) => x.kind === s.kind).length <= MAX_SAMPLES_PER_KIND)
    && iso(v.updatedAt);
}

export function patchVoice(profile: VoiceProfile, patch: Partial<Omit<VoiceProfile, "id" | "updatedAt">>, now: string = new Date().toISOString()): VoiceProfile {
  const next = { ...profile, ...patch, id: "voice" as const, updatedAt: now };
  return validVoiceProfile(next) ? next : profile;
}

/** Adds a sample; the oldest of the same kind drops once the cap is hit. */
export function addVoiceSample(profile: VoiceProfile, input: Pick<VoiceSample, "kind" | "text" | "source">, now: string = new Date().toISOString()): VoiceProfile {
  const text = input.text.trim().slice(0, MAX_SAMPLE_TEXT);
  if (!text) return profile;
  const same = profile.samples.filter((s) => s.kind === input.kind);
  const rest = profile.samples.filter((s) => s.kind !== input.kind)
    .concat(same.slice(Math.max(0, same.length - (MAX_SAMPLES_PER_KIND - 1))));
  const next: VoiceProfile = { ...profile, samples: [...rest, { id: uid(), kind: input.kind, text, source: input.source, createdAt: now }], updatedAt: now };
  return validVoiceProfile(next) ? next : profile;
}

export function removeVoiceSample(profile: VoiceProfile, id: ID, now: string = new Date().toISOString()): VoiceProfile {
  return { ...profile, samples: profile.samples.filter((s) => s.id !== id), updatedAt: now };
}

export function voiceFor(profile: VoiceProfile | undefined, kind: VoiceKind): { greeting: string; signOff: string; address: VoiceAddress; length: VoiceLength; locale: Locale; banned: string[] } {
  const base = profile ?? defaultVoiceProfile();
  const tpl = base.templates[kind];
  return {
    greeting: base.greeting ?? ((tpl.address ?? base.address) === "formal"
      ? (tpl.locale ?? base.locale) === "cs" ? "Dobrý den," : "Hello,"
      : (tpl.locale ?? base.locale) === "cs" ? "Ahoj," : "Hi,"),
    signOff: base.signOff ?? "David",
    address: tpl.address ?? base.address,
    length: base.length,
    locale: tpl.locale ?? base.locale,
    banned: base.banned,
  };
}
