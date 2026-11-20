import { connection } from "next/server";
import { badRequest, marketError, marketJson } from "@/features/finance/market/http";
import { searchSymbols } from "@/features/finance/market/service";

/** Seconds the host may give one request; upstream calls give up long before that. */
export const maxDuration = 30;

/** `GET /api/market/search?q=nvid` — ticker lookup for adding instruments to the watchlist. */
export async function GET(request: Request) {
  // Always answered per request, never prerendered at build time (what `dynamic = "force-dynamic"` did before Cache Components).
  await connection();
  const query = (new URL(request.url).searchParams.get("q") ?? "").trim();
  if (query.length < 1 || query.length > 40) return badRequest("q must be 1 to 40 characters");
  try {
    return marketJson({ results: await searchSymbols(query) }, 3600);
  } catch (error) {
    return marketError(error);
  }
}
