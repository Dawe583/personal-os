import { connection } from "next/server";
import { marketError, marketJson } from "@/features/finance/market/http";
import { MACRO_IDS } from "@/features/finance/market/macroSeries";
import { getMacro } from "@/features/finance/market/macroService";

export const maxDuration = 15;

export async function GET() {
  await connection();
  try {
    const data = await getMacro();
    const incomplete = MACRO_IDS.some((id) => !data.readings[id] || data.readings[id]?.stale);
    return marketJson(data, incomplete ? 30 : 900);
  } catch (error) {
    return marketError(error);
  }
}
