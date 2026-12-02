export interface RadarTaskSource {
  id: string;
  href: string;
}

export function validRadarTaskSource(value: unknown): value is RadarTaskSource {
  if (!value || typeof value !== "object" || !("id" in value) || !("href" in value)) return false;
  return typeof value.id === "string" && value.id.length > 0 && value.id.length <= 300
    && typeof value.href === "string" && value.href.length <= 1500
    && /^(?:\/invoices\?invoice=|\/(?:documents|people)\?id=)[a-z0-9_.!~*'()%\-]+$/i.test(value.href);
}
