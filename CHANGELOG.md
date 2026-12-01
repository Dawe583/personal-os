# Changelog

## 1.0.1

- Close the month in one flow: review recorded hours, build invoices, check payments and export that period's accountant ZIP.
- Publish an unlisted meeting link from Availability. Guests can request a real slot without an account; the same host's links cannot double-book overlapping time.
- Refresh, pause, and import requests from Meetings. Availability is a published snapshot, not a live calendar connection; the host confirms requests separately.
- Refined Skeuo materials and mobile layouts, including the Spotlight focus and dismissal behavior.

## 0.21.0

- Added a Tax & time test panel on /finance: FIFO tax lots from the trade ledger with the Czech 3-year time test (časový test), per-lot unlock dates and days-left countdowns.
- Added the 100,000 CZK annual gross-proceeds exemption bar per selectable tax year, 15% / 23% estimated tax on realized taxable gains, tax-loss harvest candidates and "tax-free within 90 days" highlights.
- Fixed the portfolio summary grid overflowing at 1024px tablet width (now 3 columns up to xl); covered by Playwright checks at 320px and 1024px in all three looks.
- Fully local and offline, in Czech and English; covered by unit and end-to-end tests.

## 0.20.0

- Made phone layouts noticeably more compact with a shared spacing and type scale, smaller page headings, tighter cards, forms and sheets, and a 56px bottom dock.
- Grouped Today reminders into a compact native-style list and tightened task rows, overview numbers and appearance settings.
- Preserved tablet and desktop sizing, all three looks, safe-area spacing and browser text scaling; phone fields retain 16px text to prevent iOS focus zoom.

## 0.19.0

- Added a Rebalance tab on /finance: target allocation by symbol or asset class with sliders, auto-normalization and a customizable drift threshold, persisted locally.
- Added a drift view with current-vs-target bars, a total-drift readout and a full buy/sell delta table in CZK.
- Added an "Invest new cash" helper that assigns new money to the most underweight buckets without selling.
- Added a dividend income card: trailing net/gross, estimated Czech 15 % withholding tax, yield on cost and yield, plus a monthly and quarterly calendar and per-symbol breakdown.
- Fully local and offline-capable, in Czech and English, across all three looks; covered by unit and end-to-end tests.

## 0.18.0

- Added a deterministic Net Worth & Runway scenario simulator on /finance: 12–60 month projections from cash, portfolio, income, expenses and subscriptions, with bull/base/bear fan-chart percentiles, inflation-adjusted median and CZK/EUR/USD FX shock sensitivity.
- Added stress presets (3-month client gap, −25% drawdown, +15% expenses, rate hike), slider controls for horizon, savings rate, return, volatility, inflation and FX, and runway / bear-runway / break-even readouts.
- Linked the simulator from /cashflow; fully local, offline-capable, Czech and English, in all three looks.
- Covered the engine with unit tests and the panel with end-to-end tests.

## 0.17.0

- Added return, volatility, max-drawdown, Sharpe-like and correlation math to the market indicator set.
- Extended the analysis readouts and chart overlays with SMA 20/200 and EMA 12/26.
- Added a Market overview panel: sector breadth gauge with a risk-on/off regime, the charted instrument's risk and return summary, and watchlist correlation and diversification breakdown, in Czech and English.
- Covered the new math and the overview panel with unit and end-to-end tests.

## 0.16.0

- Exposed all appearance, time and health-import choices on narrow phones in every look.
- Reflowed phone budget forms, trip rows and Today priorities to keep text and controls readable.
- Rebuilt Skeuo with ivory paper, charcoal dark surfaces and matching graphite chrome.
- Replaced heavy universal bevels with shallow fields, raised controls and quiet rows.
- Fixed square backgrounds behind circular gauges and preserved checked switch colours.
- Fixed Today crashing on a removed cashflow warning left behind by a merge.
