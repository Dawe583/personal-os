import { strToU8, zipSync } from "fflate";
import { encryptBackup } from "./backup-crypto";
import { incomeConfirmation, packetOverviewHtml, packetStatus, type PaperworkPacket, type PaperworkProfile } from "./paperwork";
import type { Doc, Invoice, Locale } from "./types";

/** One ZIP for a packet: overview.html (the checklist), generated proofs and packet.json. */
export function packetZip(packet: PaperworkPacket, docs: Doc[], invoices: Invoice[], profile: PaperworkProfile, locale: Locale, today: string): Uint8Array {
  const statuses = packetStatus(packet, docs, today);
  // Recipients cannot resolve local document ids: carry the title and number alongside.
  const items = statuses.items.map(({ item, doc }) => ({ ...item, document: doc ? { title: doc.title, number: doc.number } : undefined }));
  const files: Record<string, Uint8Array> = {
    "overview.html": strToU8(packetOverviewHtml(packet, statuses, locale)),
    "packet.json": strToU8(JSON.stringify({ format: "personal-os-packet", version: 1, exportedAt: new Date().toISOString(), packet: { ...packet, items } }, null, 2)),
  };
  packet.items.forEach((item, index) => {
    if (item.source.type !== "income_confirmation") return;
    const { from, to } = item.source;
    files[`income-confirmation-${index + 1}-${from}_${to}.html`] = strToU8(incomeConfirmation(invoices, profile, from, to, locale));
  });
  return zipSync(files);
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));

/** The file a packet export becomes: a raw `.zip`, or one `.json` in the same AES-GCM envelope as encrypted backups. */
export async function packetExportFile(packet: PaperworkPacket, docs: Doc[], invoices: Invoice[], profile: PaperworkProfile, locale: Locale, today: string, password?: string): Promise<{ name: string; blob: Blob }> {
  const slug = packet.title.trim().toLowerCase().replace(/[^a-z0-9á-ž]+/giu, "-").replace(/^-+|-+$/g, "") || "packet";
  const zip = packetZip(packet, docs, invoices, profile, locale, today);
  if (!password) return { name: `${slug}.zip`, blob: new Blob([zip.buffer as ArrayBuffer], { type: "application/zip" }) };
  const envelope = await encryptBackup(JSON.stringify({ format: "personal-os-packet", file: `${slug}.zip`, data: toBase64(zip) }), password);
  return { name: `${slug}.encrypted.json`, blob: new Blob([JSON.stringify(envelope)], { type: "application/json" }) };
}
