import { connection } from "next/server";
import { getCalendar, MAX_CALENDAR_SYMBOLS } from "@/features/finance/market/calendar";
import { badRequest, marketError, marketJson } from "@/features/finance/market/http";
import { normalizeId } from "@/features/finance/market/instruments";

export const maxDuration = 30;

/** `GET /api/market/calendar?symbols=AAPL,MSFT` — upcoming earnings and dividends for those tickers, and this week's U.S. and euro area releases. */
export async function GET(request: Request) {
  await connection();
  // A large portfolio sends more tickers than the calendar covers; only the first ones are looked up.
  const raw = (new URL(request.url).searchParams.get("symbols") ?? "").split(",").filter((x) => x.trim()).slice(0, MAX_CALENDAR_SYMBOLS * 4);
  const ids = raw.map(normalizeId);
  if (ids.some((id) => id === null)) return badRequest("invalid symbol");
  try {
    const calendar = await getCalendar([...new Set(ids as string[])]);
    // A partial answer is cached briefly, so a retry can reach Nasdaq again once it recovers.
    return marketJson(calendar, calendar.errors.length ? 60 : 1800);
  } catch (error) {
    return marketError(error);
  }
}
