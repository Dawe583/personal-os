# Official records (Úřední složka)

Inspired by the RFS themes *Plaid for Government Benefits* ("verify once, use everywhere") and *AI for City Hall* (applications, permits and the wait for answers). It extends Documents: a profile filled in once, packets of proof assembled for a purpose, and a log of what was submitted where and when an answer is due.

## Screens

- **My profile (Můj profil).** Business ID (IČO), VAT ID if any, addresses, bank account, health insurer, household members. Filled in once, reused by packets and exports.
- **Packets (Balíčky).** A purpose (mortgage or loan, rental, grant, public tender, custom) with a checklist of proofs. Each item is satisfied by a Document, a generated proof (income confirmation, tax return) or a manual tick, and shows what is missing and what expires before the packet's target date.
- **Submissions (Podání).** What was filed, with which authority or bank, when, the response deadline (lhůta), the reference number and the status (`draft → filed → waiting → answered | rejected | withdrawn`).

## Data

```ts
// src/lib/paperwork.ts
type PaperworkItem =
  | { kind: "profile"; id: "profile"; businessId?: string; vatId?: string; addresses: Address[]; bankAccount?: string; healthInsurer?: string; household: { name: string; relation: string; born?: DayKey }[]; updatedAt: string }
  | { kind: "packet"; id: ID; purpose: "mortgage" | "rental" | "grant" | "tender" | "custom"; title: string; targetDate?: DayKey; items: PacketItem[]; createdAt: string; updatedAt: string }
  | { kind: "submission"; id: ID; title: string; authority: string; contactId?: ID; packetId?: ID; filedOn?: DayKey; responseDue?: DayKey; reference?: string; status: SubmissionStatus; history: { at: string; status: SubmissionStatus; note?: string }[]; createdAt: string; updatedAt: string };

interface PacketItem { id: ID; label: string; source: { type: "document"; docId: ID } | { type: "income_confirmation"; from: DayKey; to: DayKey } | { type: "tax_return"; year: number } | { type: "manual" }; doneAt?: string; validUntil?: DayKey }
```

`AppData.paperwork: PaperworkItem[]` is one side domain (`personal-os:paperwork:v1`) with the next backup version; at most one `profile` item. The name avoids `records`, which sync already uses for its server rows. Packet templates (checklists per purpose, Czech and English) live in `src/lib/paperwork-templates.ts` and are copied into the packet when it is created, so editing a template never changes an existing packet.

Pure rules: `packetStatus(packet, docs, today)` returns missing, expiring and ready items; `submissionDue(submission, today)` drives reminders; status changes append to `history` and never rewrite it.

## Export

- **Income confirmation (potvrzení o příjmech).** `incomeConfirmation(invoices, profile, from, to, locale)` builds a printable page from paid invoices in the period, totals per currency (CZK conversion only with a stated rate), with the profile's identity. It is printed or saved as PDF through the browser's print dialog; no PDF library is added.
- **Packet export.** One ZIP built with the existing `fflate` dependency: `overview.html` (the checklist with sources and validity), generated proofs, and `packet.json`. Password encryption is deferred: the backup envelope cannot be decrypted back into a ZIP anywhere, so exports stay plain until a packet unlock flow exists.
- **Document scans, shipped.** A Document carries up to ten files (`Doc.files: DocFile[]`, each `{ blobKey, mime, name }`, 5 MB per file) in the attachments blob store, the same store Expenses and Contracts use. The bytes stay on the device: backups and packet exports carry the metadata (`blobKey`, mime, name) and never the file, and `BACKUP_VERSION` 31 round-trips the list while older versions restore with it absent. Removing one file in the document detail deletes its blob; deleting the document does not, so undo brings the scans back. A key without bytes (a restored backup, cleared storage) says the file is not on this device instead of failing silently. Only images and PDFs open inline; anything else downloads, so an HTML file never runs under the app origin (`openAttachment` in `src/lib/attachments.ts`). v1 packets reference documents by title, number, validity and their scans.

## Integrations

- **Documents**: expiry and notice windows; a missing document can be created from a packet item.
- **Taxes**: the filed return as proof of income (`tax_return` source).
- **People**: an authority or bank contact on a submission.
- **Reminders**: a `submission` kind for response deadlines and packet items expiring before the target date.
- **Studio overview**: missing or expiring proof for an active packet; submissions past their response deadline.

## Privacy

The profile and packets are among the most sensitive data in the app: they stay local, are never sent to the cloud assistant, and the export is the only way they leave the device. The overview lists exactly what the export contains before it is created.

## Delivery slices

1. ~~`paperwork` domain, templates, `packetStatus`, `submissionDue`, backup version, tests.~~ Shipped; `paperwork` is backup version 18.
2. ~~`/records` with Profile, Packets and Submissions; reminders kind; Studio overview signals.~~ Shipped, and the page gained a fourth tab the plan did not have (below).
3. ~~Income confirmation and the packet export.~~ Shipped as plain output: `incomeConfirmation` prints from the browser dialog and `packetZip` writes the overview, the proofs and the JSON. Password encryption stays deferred for the reason above.
4. ~~Document scans.~~ Shipped: `Doc.files`, `validDocFile`, the shared `openAttachment`, backup version 31.

A fourth slice shipped beyond this plan: **the accountant packet**. `lib/accountant.ts` builds a quarter or a whole year of invoices, expenses with receipts and bank transactions as Pohoda XML, one ISDOC per CZK invoice, three CSVs and a ZIP, and a `lock` item in the same `paperwork` domain closes a period so its invoices, expenses and transactions refuse further edits. That is why the domain carries four kinds rather than three.
