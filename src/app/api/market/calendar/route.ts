import { connection } from "next/server";
import { getCalendar, MAX_CALENDAR_SYMBOLS } from "@/features/finance/market/calendar";
import { badRequest, marketError, marketJson } from "@/features/finance/market/http";
import { normalizeId } from "@/features/finance/market/instruments";

export const maxDuration = 30;

/** `GET /api/market/calendar?symbols=AAPL,MSFT` — upcoming earnings and dividends for those tickers, and this week's U.S. and euro area releases. */
export async function GET(request: Request) {
  await connection();
  const raw = (new URL(request.url).searchParams.get("symbols") ?? "").split(",").filter((x) => x.trim());
  if (raw.length > MAX_CALENDAR_SYMBOLS * 4) return badRequest("too many symbols");
  const ids = raw.map(normalizeId);
  if (ids.some((id) => id === null)) return badRequest("invalid symbol");
  try {
    return marketJson(await getCalendar([...new Set(ids as string[])]), 1800);
  } catch (error) {
    return marketError(error);
  }
}
