# Vehicle logbook (Kniha jízd)

A Czech-specific chore no generic tracker handles: the trip log the tax office expects when a sole trader deducts car use. Every drive a client visit means typing the route, kilometres and purpose; this module makes it a ten-second entry and produces the audit-ready logbook.

## Screens

- **New trip (Nová jízda).** From/to, kilometres (or odometer start–end), purpose, linked job/client. Saved routes are suggested from history — typing "Brno" offers the last drive there with its distance.
- **Logbook (Kniha jízd).** Month view per vehicle with the business-share percentage the tax rules need; private drives are recorded too so the share is honest.
- **Year summary (Roční souhrn).** Total km, business share, and the CZK deduction at the year's rate, feeding the tax comparison as a ride on actual expenses.

## Data

```ts
// src/lib/trips.ts
interface Vehicle {
  id: ID;
  name: string;                  // "Octavia 1.6"
  plate?: string;
  fuel: "petrol" | "diesel" | "lpg" | "electric" | "hybrid";
  assetId?: ID;                  // a "vehicle" Asset, when the car is also in Majetek
}

interface Trip {
  id: ID;
  vehicleId: ID;
  date: DayKey;
  from: string; to: string;
  km: number;                    // integer kilometres; user-entered or odometer delta
  odometerStart?: number; odometerEnd?: number;
  purpose: "business" | "private" | "commute";
  jobId?: ID; clientId?: ID;
  note?: string;
  createdAt: string; updatedAt: string;
}
```

`AppData.trips: Trip[]` and `AppData.vehicles: Vehicle[]` are side domains (`personal-os:trips:v1`, `personal-os:vehicles:v1`) with the next backup versions.

## Rules (pure, `src/lib/trips.ts`)

- `businessShare(trips, vehicleId, period)`: business km ÷ total km; the percentage applied to vehicle costs under the actual-expenses regime.
- `deductionAmount(trips, rules, year)`: business km × the per-km rate and the fuel reimbursement component from the Taxes rule file (`TaxRules` gains an optional `mileage` section — rates per fuel type, verified and sourced). No rule file → the log still works, the CZK figure is hidden.
- `suggestRoute(trips, from, to)`: previous trips matching the endpoints, newest first, for one-tap reuse.
- `exportLogbook(trips, vehicle, period)`: the CSV an accountant or tax office accepts — date, route, km, purpose — in the same export format as the other modules.

## Integrations

- **Taxes**: business km and the deduction join the actual-expenses column of the regime comparison; the share applies to vehicle Expenses marked `assetId`-linked.
- **Expenses**: fuel receipts tagged to the vehicle's asset are multiplied by `businessShare`.
- **Jobs**: a trip can be linked to a job, and client visits show their drive cost on the job card.
- **Documents**: vehicle documents (STK, insurance) are Docs; reminders reuse the `asset` kind for STK expiry.
- **Studio overview**: "STK on Octavia in 30 days" and "12 unlogged odometer readings".

## Delivery slices

1. ~~`vehicles` + `trips` domains, rules with tests (share rounding, odometer vs km precedence, missing rule file), backup versions.~~ Shipped as backup version 25.
2. ~~`/trips` new trip + logbook; Czech and English, desktop and mobile.~~ Shipped, with saved-route suggestions and the month view.
3. ~~Year summary + `mileage` rule section, Expenses/Taxes integrations, CSV export, Studio overview signals.~~ Shipped: `yearStats`, the `mileage` section in the 2026 and 2027 rule files, the vehicle expense share in Taxes, `exportLogbook`, and the STK and odometer signals. `jobDriveMinor` also shows a job's drive cost on its card.

## Risks

- Rate changes every year, like Taxes: values live only in the versioned rule file, never hardcoded in the view.
- GPS tracking is deliberately out of scope: manual entry keeps the app local-first and battery-friendly.
