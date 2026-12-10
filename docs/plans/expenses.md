# Expenses and receipts (Výdaje a účtenky)

Business spending captured where it happens — a photo of a receipt on the phone — instead of a shoebox at the end of the quarter. Feeds Taxes' actual-expenses regime and the cash outlook; complements Budget (personal spending categories) rather than duplicating it.

## Screens

- **Receipt capture (Účtenka).** Camera or file → attachment kept in IndexedDB → fields proposed locally (vendor, date, total, VAT); a receipt never leaves the device unless the user sends it.
- **Expense list (Výdaje).** Month and category filters, per-currency totals, paid-by (business account, card, cash, personal to reimburse), link to a job or asset.
- **Quarter packet (Podklady pro účetní).** The export an accountant asks for: a ZIP of receipts plus a CSV of the period's expenses, generated locally.

## Data

```ts
// src/lib/expenses.ts
interface Expense {
  id: ID;
  date: DayKey;
  vendor?: string;
  totalMinor: number; currency: string;
  vatMinor?: number;                       // undefined when unknown, never assumed
  category: "material" | "travel" | "software" | "equipment" | "services" | "phone" | "office" | "marketing" | "education" | "other";
  paidBy: "business" | "card" | "cash" | "personal";
  jobId?: ID; assetId?: ID;
  receipt?: { blobKey: string; mime: string; name: string }; // image/pdf in the attachments store
  deductible: boolean;                     // user flag; not tax advice
  note?: string;
  createdAt: string; updatedAt: string;
}
```

`AppData.expenses: Expense[]` is a side domain (`personal-os:expenses:v1`) with the next backup version. Receipt blobs go in the existing attachments object-store, referenced by `blobKey`, so backups still contain the image.

## Rules (pure, `src/lib/expenses.ts`)

- `expenseTotals(expenses, filter)`: per-currency sums by month and category; unpriced VAT stays `undefined`.
- `quarterPacket(expenses, quarter)`: the ordered CSV rows (UTF-8 BOM, `;` separator like other exports) plus the list of receipt blob keys to zip.
- `deductibleTotal(expenses, taxYear)`: what Taxes adds to actual expenses; only `deductible` entries in the year.
- `reimbursable(expenses)`: `paidBy: "personal"` and deductible — the "pay yourself back" list.

## Receipt reading

Photo and PDF OCR runs on-device. In the expense draft, Review receipt text lets the user correct the scan or paste a receipt transcription, preview clearly labelled totals and other fields, apply the suggestions, then edit and save separately. The source text is held only in the open form and is never part of the expense or backup. When amounts disagree or a tax line cannot be attributed confidently, the corresponding amount remains blank for manual entry.

Optional cloud `expense_read` remains a separate follow-up: it would require an explicit receipt-specific privacy policy and a separate informed send action for one receipt image, a privately configured provider, and no other workspace data. The local review makes no assistant request and does not change any AI settings.

## Integrations

- **Taxes**: `deductibleTotal` is the actual-expenses input alongside Budget categories; the user picks one source per category to avoid double counting.
- **Cashflow**: an `expense` source for planned recurring expenses reads from the trailing average, like the existing baseline.
- **Budget**: an expense can be booked as a transaction, like subscription charges.
- **Documents**: a receipt attached to a Doc (warranty, contract) links both ways.
- **Studio overview**: "3 receipts without a category" and the quarterly export reminder.

## Delivery slices

1. ~~`expenses` domain, rules, attachment blob store reuse, backup version, tests.~~ Shipped; `expenses` is backup version 23.
2. ~~`/expenses` list and capture; Czech and English, desktop and mobile.~~ Shipped.
3. ~~Quarter packet ZIP+CSV export, Taxes and Budget integrations, Studio overview signal, optional `expense_read`.~~ Shipped except `expense_read`: the quarter packet, `deductibleTotal` in Taxes, `bookExpense` into Budget and the Today signals exist; cloud receipt-image reading is still open. On-device OCR and an editable local text review offer field proposals without sending the receipt.

## Risks

- Storage size: receipts compress to WebP on save (canvas, client-side) with a per-file cap; originals are not kept.
- Double counting with Budget: the Taxes screen makes the user choose the source per category; the plan does not merge the two domains.
