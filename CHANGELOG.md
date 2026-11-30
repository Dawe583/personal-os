# Changelog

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
