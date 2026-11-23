import type { PacketItem, PacketPurpose } from "./paperwork";
import type { DayKey } from "./types";

/** Packet checklists per purpose, Czech first with English alongside. Copied into the packet at creation, so editing a template never changes an existing packet. */

export interface PacketTemplateItem {
  cs: string;
  en: string;
  /** How the proof is most likely satisfied; the user can always retarget it. */
  source: "document" | "income_confirmation" | "tax_return" | "manual";
}

export interface PacketTemplate {
  purpose: PacketPurpose;
  cs: string;
  en: string;
  items: PacketTemplateItem[];
}

export const PACKET_TEMPLATES: PacketTemplate[] = [
  {
    purpose: "mortgage",
    cs: "Hypotéka / úvěr",
    en: "Mortgage or loan",
    items: [
      { cs: "Potvrzení o příjmech za poslední rok", en: "Income confirmation for the last year", source: "income_confirmation" },
      { cs: "Daňové přiznání za minulý rok", en: "Tax return for the previous year", source: "tax_return" },
      { cs: "Doklad totožnosti (občanský průkaz)", en: "Proof of identity (ID card)", source: "document" },
      { cs: "Výpis z účtu za poslední 3 měsíce", en: "Bank statement for the last 3 months", source: "document" },
      { cs: "Potvrzení o bezdlužnosti", en: "Debt-free confirmation", source: "manual" },
    ],
  },
  {
    purpose: "rental",
    cs: "Nájem bytu",
    en: "Rental",
    items: [
      { cs: "Potvrzení o příjmech", en: "Income confirmation", source: "income_confirmation" },
      { cs: "Doklad totožnosti", en: "Proof of identity", source: "document" },
      { cs: "Potvrzení o bezdlužnosti vůči bydlení", en: "Confirmation of no housing debt", source: "manual" },
    ],
  },
  {
    purpose: "grant",
    cs: "Dotace / grant",
    en: "Grant",
    items: [
      { cs: "Potvrzení o příjmech", en: "Income confirmation", source: "income_confirmation" },
      { cs: "Daňové přiznání za minulý rok", en: "Tax return for the previous year", source: "tax_return" },
      { cs: "Výpis z živnostenského rejstříku", en: "Trade register extract", source: "manual" },
      { cs: "Potvrzení o bezdlužnosti vůči státu", en: "Confirmation of no state debt", source: "manual" },
      { cs: "Projektový záměr", en: "Project proposal", source: "document" },
    ],
  },
  {
    purpose: "tender",
    cs: "Veřejná zakázka",
    en: "Public tender",
    items: [
      { cs: "Výpis z živnostenského rejstříku", en: "Trade register extract", source: "manual" },
      { cs: "Potvrzení o bezdlužnosti (sociální, zdravotní, daňový úřad)", en: "Debt-free confirmations (social, health, tax office)", source: "document" },
      { cs: "Daňové přiznání za minulý rok", en: "Tax return for the previous year", source: "tax_return" },
      { cs: "Reference / portfolio", en: "References / portfolio", source: "document" },
    ],
  },
  {
    purpose: "custom",
    cs: "Vlastní balíček",
    en: "Custom packet",
    items: [],
  },
];

export function packetTemplate(purpose: PacketPurpose): PacketTemplate {
  return PACKET_TEMPLATES.find((t) => t.purpose === purpose) ?? PACKET_TEMPLATES[PACKET_TEMPLATES.length - 1];
}

/** Instantiates a template item: document items start unlinked, generated proofs get a sensible period. */
export function templatePacketItem(item: PacketTemplateItem, today: DayKey): Omit<PacketItem, "id"> {
  const year = Number(today.slice(0, 4));
  if (item.source === "income_confirmation") {
    return { label: item.cs, source: { type: "income_confirmation", from: `${year - 1}-01-01`, to: `${year - 1}-12-31` } };
  }
  if (item.source === "tax_return") {
    return { label: item.cs, source: { type: "tax_return", year: year - 1 } };
  }
  if (item.source === "document") {
    return { label: item.cs, source: { type: "document" } };
  }
  return { label: item.cs, source: { type: "manual" } };
}

/** Localizes a copied item label; the label itself is already copied, so this only runs at creation. */
export function templateItems(purpose: PacketPurpose, today: DayKey, locale: "cs" | "en"): Omit<PacketItem, "id">[] {
  return packetTemplate(purpose).items.map((item) => {
    const built = templatePacketItem(item, today);
    return { ...built, label: locale === "cs" ? item.cs : item.en };
  });
}
