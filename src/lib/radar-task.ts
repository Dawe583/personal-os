import type { AppData } from "./types";

export interface RadarTaskSource {
  id: string;
  href: string;
}

const target = /^(?:\/(invoices)\?invoice=|\/(documents|people)\?id=)([A-Za-z0-9_.!~*'()%\-]+)$/;

export function validRadarTaskSource(value: unknown): value is RadarTaskSource {
  if (!value || typeof value !== "object" || !("id" in value) || !("href" in value)) return false;
  return typeof value.id === "string" && value.id.length > 0 && value.id.length <= 300
    && typeof value.href === "string" && value.href.length <= 1500
    && target.test(value.href);
}

export function radarTaskSourceExists(source: RadarTaskSource, data: Pick<AppData, "invoices" | "documents" | "people">): boolean {
  const match = target.exec(source.href);
  if (!match) return false;
  const [, invoice, other, encodedId] = match;
  let id: string;
  try { id = decodeURIComponent(encodedId); } catch { return false; }
  const records = invoice ? data.invoices : other === "documents" ? data.documents : data.people;
  return records.some((record) => record.id === id);
}
