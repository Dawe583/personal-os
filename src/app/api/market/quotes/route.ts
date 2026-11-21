import { connection } from "next/server";
import { badRequest, marketError, marketJson } from "@/features/finance/market/http";
import { normalizeId } from "@/features/finance/market/instruments";
import { getQuotes } from "@/features/finance/market/service";
import { MAX_QUOTE_SYMBOLS } from "@/features/finance/market/types";

/** Seconds the host may give one request; upstream calls give up long before that. */
export const maxDuration = 30;

/** `GET /api/market/quotes?symbols=SPX,XAUUSD,BTCUSD[&spark=0]` — live quotes with source metadata and sparkline closes. */
export async function GET(request: Request) {
  // Always answered per request, never prerendered at build time (what `dynamic = "force-dynamic"` did before Cache Components).
  await connection();
  const params = new URL(request.url).searchParams;
  const raw = (params.get("symbols") ?? "").split(",").filter((x) => x.trim());
  if (raw.length === 0) return badRequest("symbols is required");
  if (raw.length > MAX_QUOTE_SYMBOLS) return badRequest(`at most ${MAX_QUOTE_SYMBOLS} symbols`);
  const ids = raw.map(normalizeId);
  if (ids.some((id) => id === null)) return badRequest("invalid symbol");
  try {
    return marketJson(await getQuotes([...new Set(ids as string[])], { spark: params.get("spark") !== "0" }), 15);
  } catch (error) {
    return marketError(error);
  }
}
