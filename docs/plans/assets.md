# Assets and equipment (Majetek a vybavení)

Inspired by the RFS theme *Wall Street for the Physical Buildout*, scaled to a studio: what the equipment cost, how it is financed, what it is worth now and what it has earned. Lowest priority of the six.

## Screens

- **Equipment list (Seznam vybavení).** Price, purchase date, supplier, serial number, warranty and insurance, with the documents that prove them.
- **Depreciation and leasing (Odpisy a leasing).** Instalments, remaining balance and book value over time; the tax depreciation schedule when the asset is depreciated for tax.
- **Return (Návratnost).** How much of the cost the linked jobs have covered and the projected payback month.

## Data

```ts
// src/lib/assets.ts
interface Asset {
  id: ID;
  name: string;
  category: "computer" | "camera" | "audio" | "lighting" | "vehicle" | "furniture" | "software" | "other";
  purchasedOn: DayKey;
  priceMinor: number; currency: string;
  supplier?: string; serial?: string;
  warrantyUntil?: DayKey;
  insurance?: { provider: string; policy?: string; until?: DayKey; docId?: ID };
  docIds: ID[];                                   // receipts, warranty cards (Documents)
  financing?: { type: "lease" | "loan"; instalmentMinor: number; every: "monthly" | "quarterly"; firstOn: DayKey; count: number; residualMinor?: number };
  depreciation?: { method: "straight" | "accelerated"; group: number; startYear: number }; // rates come from the tax rule file
  jobShares: { jobId: ID; percent: number }[];   // share of each job's margin credited to this asset
  disposedOn?: DayKey; disposalMinor?: number;
  createdAt: string; updatedAt: string;
}
```

`AppData.assets: Asset[]` is a side domain (`personal-os:assets:v1`) with the next backup version.

## Rules (pure)

- `instalments(asset)`: dated payments and the remaining balance.
- `bookValue(asset, rules, year)`: tax depreciation by year from the Taxes rule file (`TaxRules` gains a `depreciation` section with groups, periods, method coefficients and the tangible-asset threshold, verified and sourced like every rule). Without a rule file the schedule is not shown; nothing is guessed.
- `assetReturn(asset, jobs)`: the sum of each linked job's margin (from `lib/jobs.ts`) times its share, against the total cost of ownership; a job with unknown margin counts as unknown, not zero.

## Integrations

- **Budget**: an instalment or purchase can be booked as a transaction, like subscription charges.
- **Cashflow**: `assetEvents()` adds instalments and planned purchases to the outlook.
- **Taxes**: depreciation joins actual expenses in the regime comparison.
- **Documents**: receipts and warranty cards; a warranty can create a Document with its expiry.
- **Reminders and Studio overview**: an `asset` kind for warranty and insurance ends.

## Delivery slices

1. ~~`assets` domain, instalments, return and (with the Taxes rule section) book value, backup version, tests.~~ Shipped; `assets` is backup version 21, and `TaxRules` carries the depreciation section.
2. ~~`/assets` with the three screens; Budget booking, Cashflow events, reminders kind and Studio overview signal.~~ Shipped: the list, depreciation and return tabs, a charge booked into Budget once, `assetEvents` in the Cashflow outlook, the warranty and insurance reminder kind and the radar items.
