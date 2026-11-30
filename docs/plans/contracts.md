# Contracts (Smlouvy)

The signed-paper layer between Offers and Records: which contracts are in force, what each obliges the studio to do, when they renew or end, and where the signed file is. Documents stores expiry dates; Contracts stores obligations.

## Screens

- **Contract list (Smlouvy).** Per client: type (work contract, NDA, framework, maintenance), status (draft → sent → signed → active → ended), value and term.
- **Contract detail.** The signed file (attachment), obligations list ("deliver monthly report", "30-day notice"), renewal clause, linked jobs and offers.
- **Obligations calendar (Závazky).** Renewals, notice deadlines and deliverable dates as reminders, not just events on a list.

## Data

```ts
// src/lib/contracts.ts
interface Contract {
  id: ID;
  clientId: ID;
  title: string;
  kind: "work" | "nda" | "framework" | "maintenance" | "other";
  status: "draft" | "sent" | "signed" | "active" | "ended" | "terminated";
  signedOn?: DayKey; startsOn?: DayKey; endsOn?: DayKey;
  autoRenew?: boolean; noticeDays?: number;   // deadline = endsOn - noticeDays
  valueMinor?: number; currency?: string;      // total or monthly, by `valueKind`
  valueKind?: "total" | "monthly";
  file?: { blobKey: string; mime: string; name: string };
  obligations: { id: ID; title: string; every?: "monthly" | "quarterly" | "once"; dueOn?: DayKey; doneOn?: DayKey[] }[];
  jobIds: ID[]; offerIds: ID[]; docIds: ID[];
  createdAt: string; updatedAt: string;
}
```

`AppData.contracts: Contract[]` is a side domain (`personal-os:contracts:v1`) with the next backup version. The signed file uses the same attachment blob store as Expenses receipts.

## Rules (pure, `src/lib/contracts.ts`)

- `contractDeadlines(contract, today)`: renewal and notice deadlines, deliverable due dates; returns dated `ContractDeadline[]` for reminders.
- `contractValue(contract)`: normalized monthly equivalent for the list, or `undefined` when unknown.
- `activeContracts(data, clientId)`: contracts in force for a client.
- `obligationsDue(data, today)`: obligations whose `dueOn` approaches and has no `doneOn` — the "what do I owe this client" answer.

## Integrations

- **Offers**: converting an offer can create a draft contract from its work items; a contract link appears on the offer.
- **Jobs**: active contracts show on the job card; uncontracted jobs over a value threshold are a Studio overview hint, not a block.
- **Records**: a signed contract is proof for official filings; the Records checklist can require it.
- **Documents**: the contract file can be a Doc for expiry tracking; notice deadlines feed a `contract` reminder kind.
- **Cashflow**: monthly contracts with a value feed the outlook as a `contract` source — the recurring-revenue piece the W27 modules never had.
- **Studio overview**: "NDA with Acme ends in 20 days — notice by Friday".

## Delivery slices

1. ~~`contracts` domain, rules with tests (notice deadlines, monthly normalization, auto-renew), backup version.~~ Shipped; `contracts` is backup version 24.
2. ~~`/contracts` list, detail and obligations calendar; Czech and English, desktop and mobile.~~ Shipped.
3. ~~Offer→contract draft, Cashflow `contract` events, reminders kind, Studio overview signals.~~ Shipped: `draftContractFromOffer`, `contractCashEvents`, the contract reminder kind and the radar items. Retainer income and recurring invoices arrived with it: a monthly contract's value is added to the outlook minus invoices already issued for that month.

## Risks

- Not legal advice: templates are out of v1 entirely — the module tracks signed files, it does not generate them.
- Obligations stay manual: no AI extraction from contract files in v1; the optional `contract_read` assistant mode is a later follow-up.
