# Expert OS — YC RFS research and product direction

Date: 2026-12-08. Sources: [Y Combinator Requests for Startups](https://www.ycombinator.com/rfs/) (Winter 2027), official pricing pages for [Motion](https://www.usemotion.com/pricing), [Reclaim](https://reclaim.ai/pricing), [Notion](https://www.notion.com/pricing), plus public positioning of local-first AI workspaces such as [Vodou](https://vodou.ai/) and [AGNT](https://agnt.gg/).

## Decision

Build Personal OS as the **Expert OS for one-person expert businesses**: a local-first operating system that turns an ordinary freelancer or solo operator into a credible expert across sales, delivery, finance, tax, evidence and client communication.

This follows YC's **“The $15-an-Hour Expert”** RFS most closely. The air-gapped RFS is the differentiation layer, not the company idea: the product keeps sensitive life and business data on the user's device by default, then makes cloud AI explicit, scoped and optional.

## Why this RFS wins

YC's newest Winter 2027 list is weighted toward infrastructure, government, robotics, energy and capital-intensive companies. Those are poor fits for Personal OS. Two ideas are directly relevant:

1. **The $15-an-Hour Expert** — software plus AI that lets a non-credentialed operator perform work previously reserved for specialists. Personal OS already contains the operating surface for exactly that outcome: inquiries, quotes, jobs, time, invoices, contracts, taxes, expenses, records, client communication and review.
2. **AI for the Air-Gapped Economy** — valuable data cannot leave the customer's walls. Personal OS is already local-first, offline-capable and selective about cloud context. That is a rare architectural asset, but the initial market should be privacy-conscious solo professionals rather than defense, hospitals or nuclear plants.

The winning synthesis is therefore:

> **A masterpiece-quality, local-first business cockpit that gives solo experts the judgement, evidence and operating discipline of a larger firm.**

## Winter 2027 RFS fit review

| RFS | Fit | Verdict |
| --- | ---: | --- |
| The $15-an-Hour Expert | 10/10 | Best fit. Directly monetizable, aligned with existing freelance workflows, feasible without new infrastructure. |
| AI for the Air-Gapped Economy | 9/10 | Strong differentiation. Use it as the privacy/trust layer and later enterprise wedge. |
| LLMs That Write Well | 6/10 | Important feature input for Studio Voice; too model-centric and capital-intensive as the whole company. |
| Plaid for Government Benefits | 4/10 | Official records overlap, but requires government data rails and regulatory distribution. |
| AI for City Hall | 3/10 | Large market, wrong buyer and workflow for this product. |
| Vertical Foundation Models | 3/10 | Research-lab problem; use vertical workflows, not a new foundation model. |
| Wall Street for the Physical Buildout | 1/10 | Different industry and balance-sheet requirements. |
| Data Center Supply Chain | 1/10 | No meaningful overlap. |
| Robots Made in America | 1/10 | Hardware/manufacturing company, not a software evolution. |
| Abundant Space Access | 0/10 | Unrelated. |

## Market and monetization readout

The productivity market is crowded, but the **earning workflow** is not:

- Notion sells broad workspace/document collaboration at roughly $10–20 per user/month, with fuller AI at the higher tier.
- Reclaim sells calendar automation at roughly $10–18 per user/month.
- Motion sells AI planning at roughly $19–29 per user/month.
- New local-first AI workspaces emphasize memory, routing and ownership, often around $10–20/month or bring-your-own-key pricing.

None of these owns the chain **inquiry → price → scope → delivery → proof → invoice → tax → renewal** for a one-person expert business. Personal OS already does. That chain is tied to money made and money kept, so willingness to pay can exceed generic productivity software.

Recommended packaging:

| Tier | Price hypothesis | Buyer promise |
| --- | ---: | --- |
| Free / local | €0 | Offline personal workspace, limited advanced automation. |
| Expert | €12–19/month | Cross-module expert intelligence, productized services, client-ready outputs, finance/tax workflows. |
| Expert Pro / BYOK | €24–39/month | Advanced AI controls, comparison/evals, deeper automation, priority templates and release channels. |
| Studio later | per seat | Only after the deferred client portal returns to scope. |

Initial MRR should come from individual experts, not teams. The first revenue target is narrow: Czech/Slovak freelancers and small studios who already invoice clients and feel tax/admin pain. Expansion can follow English-speaking solo consultants once the workflow and visual quality are exceptional.

## Product thesis

Personal OS should not become another dashboard of disconnected modules. It should become a compounding expert system:

1. **Capture reality** — time, offers, jobs, contracts, invoices, expenses, taxes and communication already exist as structured evidence.
2. **Infer operating judgement** — calculate effective rate, win rate, recurring revenue, pipeline quality, scope risk, productization opportunities and missing proof.
3. **Recommend the next expert move** — follow up, raise a rate, package repeated work, protect scope, convert retainers, close the month, prepare the accountant packet.
4. **Draft with boundaries** — local-first by default; cloud AI only receives explicit, visible context and proposes drafts/actions for approval.
5. **Compound the user's expertise** — repeated delivery becomes playbooks, templates, benchmark data and stronger pricing.

## Visual and experience analysis

The current app already has strong foundations: calm surfaces, excellent sidebar hierarchy, tactile light theme, readable cards, accessible controls and genuinely premium daily planning. The Today screen is credible and polished. It is not yet an “absolute masterpiece” because the experience still behaves like a collection of very good modules.

Masterpiece gaps:

1. **Narrative intelligence** — screens show records, but not enough “what this means” and “what to do next”.
2. **Cross-module inevitability** — the product should feel impossible to replace because every module strengthens the others.
3. **Emotional payoff** — the user should feel more capable, wealthier and more in control after 30 seconds, not only more organized.
4. **Liquid Glass precision** — floating layers need true translucency, optical separation and disciplined use; content should remain calm and readable.
5. **Craft details** — more exact empty states, numeral rhythm, inline evidence, context-sensitive microcopy and fewer generic cards.
6. **Monetization polish** — release needs marketing, pricing, onboarding, activation, account/billing boundaries and upgrade moments that do not damage trust.

Design direction for the next wave:

- Keep the neutral Apple-like foundation; do not chase colourful gradients.
- Use bento composition only where hierarchy benefits: one strong insight hero, then evidence and actions.
- Every insight must link to source records; no black-box “AI score”.
- Use progressive disclosure: confident recommendation first, underlying proof one click away.
- Use motion for orientation, not decoration; respect reduced motion/transparency.
- Czech copy remains first-class: correct plurals, natural business language, no translated SaaS clichés.

## First implementation wave

The first slice is `/expert`, a local-first **Expert intelligence** surface. It requires no new persistence and no cloud dependency:

- recurring revenue and ARR derived from active contracts,
- weighted pipeline and win rate from offers,
- effective hourly performance from completed jobs,
- repeated service patterns that can become productized offers,
- ranked next moves with links back to Offers, Jobs, Contracts, Time and Invoices.

The client-rate view links each displayed rate back to the completed jobs and logged time behind it; the rate can be expanded to inspect each job's value after direct costs.

Later waves:

1. **Productized service playbooks** — reusable scope, delivery checklist, price floor, evidence template and client-safe output. The first local slice is implemented on this branch: service packages can keep an internal minimum price, delivery checklist and evidence reminder. The client copy includes only the agreed scope and delivery steps.
2. **Rate and packaging advisor** — compare effective rate by client/service, detect stale rates and recommend package pricing.
3. **Expert memory** — reusable proof, outcomes, testimonials, decisions and delivery patterns linked to real work.
4. **Release monetization shell** — activation, billing, pricing page, paywall states, upgrade analytics and cancellation-safe local data export.
5. **Air-gapped trust center** — visible data-boundary controls, local model support, audit log and cloud-context receipts.
6. **Masterpiece pass** — visual system refinement across Today, Expert, Money and Clients before adding more breadth.

## Non-goals for now

- No client portal expansion until the agreed release window.
- No foundation-model training.
- No government-benefits integrations.
- No robotics, space, data-center or physical-infrastructure pivots.
- No cloud requirement for core workflows.

## Success measures

The Expert OS direction is working when it measurably increases:

- sent-offer follow-up speed,
- win rate and average effective hourly rate,
- recurring revenue share and forecast confidence,
- percentage of work covered by contracts and evidence,
- weekly active use of cross-module recommendations,
- conversion from free local workspace to paid Expert tier after release.
