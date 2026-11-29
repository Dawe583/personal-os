# Studio voice (Hlas studia)

Inspired by the RFS theme *LLMs That Write Well*: drafts that sound like the studio, not like a model. The style is written down once and every AI draft for clients uses it; corrections become new examples.

## Screens

- **My style (Můj styl)** in Settings: sample texts, greeting and sign-off, length, banned phrases, formal or informal address (vykání or tykání), and language (Czech or English), each per kind of message when it differs.
- **Templates (Šablony)**: inquiry reply, quote follow-up, invoice reminder, weekly client report and handover e-mail, each with placeholders and its own sample texts.
- **Draft panel** wherever a draft is made: the draft, a before/after view against the user's edit, and **Save as example**.

## Data

```ts
// src/lib/voice.ts
type VoiceKind = "inquiry_reply" | "quote_followup" | "invoice_reminder" | "weekly_report" | "handover";
interface VoiceProfile {
  id: "voice";
  locale: Locale;
  address: "formal" | "informal";
  greeting?: string;
  signOff?: string;
  length: "short" | "medium" | "long";
  banned: string[];                          // phrases never to use
  templates: Record<VoiceKind, { body: string; locale?: Locale; address?: "formal" | "informal" }>;
  samples: { id: ID; kind: VoiceKind | "general"; text: string; source: "pasted" | "correction"; createdAt: string }[]; // capped: 20 per kind
  updatedAt: string;
}
```

`AppData.voice: VoiceProfile[]` (at most one) is a side domain (`personal-os:voice:v1`) with the next backup version.

## Drafting interface

Studio voice introduces the one interface every module drafts through, so My AI can later swap providers without touching call sites:

```ts
// src/lib/ai/draft.ts — pure template path and the cloud prompt
interface DraftRequest { kind: VoiceKind; locale: Locale; context: Record<string, string>; voice?: VoiceProfile }
interface Draft { text: string; provider: "template" | "cloud" | string; warnings: string[] }
function templateDraft(request: DraftRequest): Draft;   // fills the template, always available offline
function styleLint(text: string, profile: VoiceProfile, kind: VoiceKind): DraftWarning[];
function voiceDraftPrompt(request: DraftRequest): { system: string; user: string };
// src/lib/ai/run.ts — the model path, gated by the AI policy
function modelDraft(request: DraftRequest, signal: AbortSignal): Promise<Draft>;
```

- **Template provider (always available, offline).** Fills the template's placeholders from `context`, applies greeting, sign-off and address.
- **Cloud provider.** A `draft` mode on `/api/assistant`: the style guide, up to five samples of that kind (length-capped), and the context. The context comes only from each caller's allowlist function, for example `offerClientText` for a quote and number, client, amount and due date for an invoice reminder; internal costs, margins and notes never enter it. Samples and context are delimited as untrusted data in the system prompt, like selected notes today.
- **Style lint (local, every provider).** Banned phrases, the wrong form of address and length outside the chosen range are returned as `warnings` and highlighted in the panel.

The function and its provider list live in `src/lib/ai/`; My AI adds providers and the policy that chooses one.

## Call sites

| Where | Kind | Context allowlist |
| --- | --- | --- |
| Offers, open inquiry | `inquiry_reply` | inquiry title, client, the user's notes for the reply |
| Offers, sent quote | `quote_followup` | `offerClientText`, sent date, valid-until |
| Invoices, overdue | `invoice_reminder` | number, client, amount, currency, due date, days overdue |
| Assistant → Client reports | `weekly_report` | existing report payload, now with the voice |
| Launch and handover (#64) | `handover` | the client summary's allowlist |

Each draft is copied or opened in the mail app; nothing is sent from Personal OS.

## Delivery slices

1. ~~`voice` domain, template drafting and style lint, Settings → My style, tests.~~ Shipped; `voice` is backup version 19.
2. ~~Cloud `draft` mode with request validation and caps; draft panel with before/after and Save as example; the five call sites.~~ Shipped: `mode: "draft"` on `/api/assistant`, `DraftPanel` in Offers, Invoices, Client reports and Launch and handover.
