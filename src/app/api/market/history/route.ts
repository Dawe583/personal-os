import { connection } from "next/server";
import { badRequest, marketError, marketJson } from "@/features/finance/market/http";
import { isRange, normalizeId } from "@/features/finance/market/instruments";
import { getHistory, RANGE_PLAN } from "@/features/finance/market/service";

/** Seconds the host may give one request; upstream calls give up long before that. */
export const maxDuration = 30;

/** `GET /api/market/history?symbol=AAPL&range=3M` — OHLCV bars for one instrument, with indicator warm-up before `visibleFrom`. */
export async function GET(request: Request) {
  // Always answered per request, never prerendered at build time (what `dynamic = "force-dynamic"` did before Cache Components).
  await connection();
  const params = new URL(request.url).searchParams;
  const id = normalizeId(params.get("symbol") ?? "");
  const range = params.get("range") ?? "3M";
  if (!id) return badRequest("symbol is required");
  if (!isRange(range)) return badRequest("range must be one of 1D, 1W, 1M, 3M, 1Y, ALL");
  try {
    const history = await getHistory(id, range);
    // Long ranges are cached for a while upstream, but the newest bar follows the live quote, so the CDN holds them for five minutes at most.
    return marketJson(history, history.stale ? 15 : Math.min(300, Math.round(RANGE_PLAN[range].ttlMs / 1000)));
  } catch (error) {
    return marketError(error);
  }
}
