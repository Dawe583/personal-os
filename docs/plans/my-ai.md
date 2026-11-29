# My AI (Moje AI)

Inspired by the RFS themes *Own Your Intelligence* and *AI for the Air-Gapped Economy*: a model on the user's own data, running where they choose, judged by evaluations from their own work. It fits the local-first architecture and is a privacy argument for the product.

## Screens (Settings → AI)

- **Providers.** Which providers are configured and reachable: on-device rules (always), a model in the browser (WebGPU), a model on the local network (Ollama or LM Studio) and the existing Cloud assistant.
- **Privacy per area.** For each data area (Health, Journal, Finance and Budget, Records, Clients and jobs, Notes) the providers it may use. Health, Journal, Finance and Records default to local only; Cloud is never the default for any area.
- **Evaluations (Evaly z praxe).** Acceptance rate by task kind and provider, and **Compare two providers** on the user's own saved examples.

## Architecture

```
src/lib/ai/
  draft.ts       template draft, style lint and the cloud prompt from Studio voice
  providers.ts   AiProvider interface and registry
  policy.ts      chooseProvider / chooseModelProvider(area, settings, availability) → provider | "blocked"
  run.ts         modelDraft() — one draft through the chosen model provider
  webgpu.ts      in-browser model slot (reports unsupported, see below)
  lan.ts         OpenAI-compatible endpoint on the local network
  cloud.ts       wraps /api/assistant
  evals.ts       example log, scores and comparisons (pure)
```

```ts
interface AiProvider {
  id: "rules" | "webgpu" | "lan" | "cloud";
  available(): Promise<{ ok: true; model: string } | { ok: false; reason: "unsupported" | "not_configured" | "unreachable" | "offline" }>;
  complete(input: { system: string; user: string; maxTokens: number; signal: AbortSignal }): Promise<string>;
}
```

- **Policy is the only gate.** Every AI call names its data area; `chooseProvider(area, settings, availability)` returns a provider allowed for that area or `blocked`, and `chooseModelProvider` does the same for tasks that need a real model. The UI says why. A unit test enumerates every call site's area so a new feature cannot skip the policy.
- **WebGPU.** Not shipped: `webgpu.ts` reserves the provider slot and its experimental switch, and reports `unsupported` because no runtime is bundled yet. The plan is an open-weight model run in the browser through a maintained WebGPU runtime, loaded only after the user downloads it from Settings (size shown first) and cached for offline use. Feature-detected; on devices without WebGPU or enough memory it reports `unsupported` instead of failing at use. Phones, iPhone Safari especially, are the main risk; the provider ships behind the experimental switch until it is measured on a real device.
- **Local network.** An OpenAI-compatible base URL and model name. Browsers block plain `http` requests from the HTTPS app except to `localhost`, and the server must allow the app's origin (CORS); Settings explains both and tests the connection. Requests go directly from the browser to that server, never through the Personal OS backend.
- **Cloud.** The existing `/api/assistant` with its access token, quota and caps; only for areas the user allowed.

Provider settings and the area policy are device settings in `localStorage` (`personal-os:ai:v1`), like reminders, because a LAN address or a downloaded model belongs to one device. They are not in backups or sync.

## Evaluations

```ts
interface AiExample {
  id: ID;
  task: VoiceKind | "weekly_review" | "project_plan" | "tax_explain";
  area: AiArea;
  provider: string; model: string;
  input: string;              // the exact prompt sent, stored only on this device
  output: string;
  outcome: "approved" | "edited" | "rejected";
  final?: string;             // the user's edited version
  createdAt: string;
}
```

`AppData.aiExamples: AiExample[]` is a side domain (`personal-os:aiExamples:v1`) with the next backup version, capped at 500 newest examples, and is included in backups only when the user opts in (examples may contain client text). Every draft panel records the outcome when the user approves, edits or discards. **Compare** reruns up to 20 chosen examples through two providers and shows the pairs blind, in random order; the user's picks become a win rate. Inputs are rerun only through providers the example's area allows.

## Integrations

- **Studio voice**: `draft()` chooses the provider through the policy; corrections saved as examples feed both voice samples and evaluations.
- **Assistant**: weekly review and project planning move onto `draft()`-style calls with areas.
- **Taxes**: `tax_explain` can run locally.
- **Cashflow**: a forecasting model stays out of scope until a provider can return structured series; noted here so it goes through the same policy when it comes.

## Delivery slices

1. ~~Provider interface, policy with call-site test, rules, LAN and cloud providers, Settings → AI (providers and privacy per area).~~ Shipped.
2. ~~`aiExamples` domain, outcome recording in draft panels, Evaluations screen and Compare.~~ Shipped; `aiExamples` is backup version 20 and included only with the backup opt-in.
3. WebGPU provider behind the experimental switch, with model download, offline cache and device measurements recorded in this plan. Open: the switch and the provider interface ship, the runtime does not.

## Risks

- In-browser model speed and memory on iPhones (highest risk; slice 3 is experimental until measured).
- Mixed-content and CORS limits for LAN servers; documented, tested in Settings.
- Stored prompts contain private text; local only, capped, opt-in for backups.
