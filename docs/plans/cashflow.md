# Cashflow and forecast (Cashflow a prognóza)

Inspired by the RFS theme *Vertical Foundation Models*: a time-series outlook and typed decisions with a probability, instead of prose. Built in [#65](https://github.com/Dawe583/personal-os/pull/65), now merged; this page records its architecture as shipped and the follow-ups the other plans depend on.

## Screens

- **Outlook.** 3, 6 or 12 months of confirmed invoices, active jobs, offers weighted by acceptance chance, subscriptions and the baseline of recurring expenses.
- **Runway.** The day the balance first drops below the reserve, and how many months the reserve lasts.
- **Scenarios.** Exclude a job or include an offer; scenarios never change source records.

## Architecture (as in #65)

- `src/lib/cashflow.ts`, pure: `forecastCashflow(data, plan, scenario, extraEvents)` returns the months, events, daily balances and the job and offer rows; `latePaymentRisk(invoice, invoices, today)` and `offerAcceptance(offer, offers, today)` are smoothed frequencies from the client's own history and report the sample size. `upcomingReserveBreach(forecast, plan, today)` decides the warning day, and `cashflowSignals(data, today)` turns it into one breach per plan for the Smart Today radar, so no banner sits on Today.
- `AppData.cashflow: CashflowPlan[]`, one plan per currency (balance, reserve, horizon, scenario selection), stored as a side domain under `personal-os:cashflow:v1`; backup version 16 adds it.
- Currencies stay separate. An invoice reduces a matching job of the same client once, oldest engagement first; a converted offer never counts twice with its job. Baseline expenses are a three-month moving average with optional prior-year seasonality.
- Nothing leaves the device. A hosted time-series model (TimesFM class) stays optional and later, behind My AI's provider policy.

## Integration contracts for later modules

| From | Contract | Used by |
| --- | --- | --- |
| Taxes | `taxEvents(rules, taxYear, today): CashEvent[]` with `source: "tax"`: income tax, social and health insurance advances | Shipped: `CashflowView` passes them as `extraEvents`, so the outlook and runway include tax outflows |
| Assets | `assetEvents(assets, today): CashEvent[]` with `source: "asset"`: lease and loan instalments, planned purchases | Shipped: passed the same way |
| Contracts | `contractCashEvents(...)` with `source: "contract"`: monthly retainer income minus invoices already issued for that month | Shipped inside `forecastCashflow` |
| Studio overview | `cashflowSignals(data, today): { currency, date }[]` feeds the Smart Today radar as `reserve` items, keyed per breach day | Shipped: Today has no separate warning banner |

Adding a `source` value is a type change only; the forecast already sums events by month.

## Delivery status

1. ~~Merge #65 (domain, screens, Today warning).~~ Merged.
2. ~~Accept `tax`, `asset` and `contract` events; add source filtering to Outlook.~~ Shipped. The monthly breakdown selector filters invoices, jobs, offers, contract retainers, the Budget expense baseline, subscriptions, tax advances and asset instalments. It changes only this breakdown, not the forecast or balance; when a source has no movements in the period, the breakdown shows an empty state. [The 320px Playwright scenario](../../e2e/cashflow.spec.ts#L3) covers filtering, the empty state, resetting to all sources, unchanged forecast metrics and horizontal overflow.
3. ~~Move the reserve warning into the Studio overview card.~~ Shipped: `cashflowSignals` replaced `ReserveWarning`, and the radar item opens `/cashflow?currency=<CUR>`.

No other Cashflow implementation slice is currently listed as pending.
