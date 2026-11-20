import { MarketFailure } from "./normalize";
import { toMarketError } from "./service";
import type { MarketError } from "./types";

const STATUS: Record<MarketError["code"], number> = { bad_request: 400, unknown_symbol: 404, no_data: 404, rate_limited: 503, timeout: 504, upstream: 502, blocked: 502 };

/** A successful market response the CDN may reuse for `seconds`, so many clients cost the providers one request. */
export function marketJson(body: unknown, seconds: number): Response {
  return Response.json(body, { headers: { "Cache-Control": `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${seconds * 4}` } });
}

/** Errors are always JSON with a machine-readable code; they are never cached. */
export function marketError(error: unknown): Response {
  const body = toMarketError(error);
  return Response.json({ error: body }, { status: STATUS[body.code], headers: { "Cache-Control": "no-store", ...(body.code === "rate_limited" ? { "Retry-After": "30" } : {}) } });
}

export function badRequest(message: string): Response {
  return marketError(new MarketFailure("bad_request", message));
}
