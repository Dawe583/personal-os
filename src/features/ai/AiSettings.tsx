"use client";

import { useEffect, useMemo, useState } from "react";
import { Button, Card, CardHeader, Field, Input, ProgressBar, Segmented, Select } from "@/components/ui/primitives";
import { Brain, Check, Cpu, Plugs, ShieldCheck, Sparkle, WarningCircle } from "@/components/icons";
import { useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { AI_AREAS, AI_MODEL_PROVIDERS, AI_PROVIDER_IDS, readAiSettings, refreshAiSettings, saveAiSettings, useAiSettings, validLanUrl, type AiArea, type AiAvailability, type AiModelProviderId, type AiProviderId } from "@/lib/ai/policy";
import { checkAiProviders } from "@/lib/ai/providers";
import { compareCandidates, exampleScores, shuffled, type AiExample } from "@/lib/ai/evals";
import { rerunExample } from "@/lib/ai/run";
import { cn } from "@/lib/utils";

const PROVIDER_ICONS: Record<AiProviderId, React.ReactNode> = {
  rules: <ShieldCheck />,
  webgpu: <Cpu />,
  lan: <Plugs />,
  cloud: <Brain />,
};

/** Settings → AI: provider status, privacy per data area and evals from real drafts. */
export function AiCard() {
  const t = useT();
  const settings = useAiSettings();
  const examples = useStore((s) => s.aiExamples);
  const [status, setStatus] = useState<Partial<Record<AiProviderId, AiAvailability>>>({});
  const [testing, setTesting] = useState(false);

  const test = async () => {
    setTesting(true);
    try {
      setStatus(await checkAiProviders(readAiSettings()));
    } finally {
      setTesting(false);
    }
  };
  useEffect(() => {
    refreshAiSettings();
    let live = true;
    void checkAiProviders(readAiSettings()).then((s) => { if (live) setStatus(s); });
    return () => { live = false; };
  }, [settings.lan.baseUrl, settings.lan.model, settings.webgpuEnabled]);

  const toggleArea = (area: AiArea, provider: AiModelProviderId) => {
    const current = settings.areas[area];
    const next = current.includes(provider) ? current.filter((p) => p !== provider) : [...current, provider];
    saveAiSettings({ areas: { ...settings.areas, [area]: next } });
  };

  return (
    <>
      <Card id="ai-settings" className="scroll-mt-6" data-testid="ai-card">
        <CardHeader title={t("ai.title")} icon={<Brain />} />
        <p className="text-sm leading-relaxed text-fg-muted">{t("ai.hint")}</p>

        <ul className="mt-4 space-y-2" data-testid="ai-providers">
          {(["rules", "webgpu", "lan", "cloud"] as AiProviderId[]).map((id) => {
            const s = status[id];
            return (
              <li key={id} className="flex items-center gap-3 rounded-xl bg-fill px-3 py-2.5">
                <span className="text-fg-muted">{PROVIDER_ICONS[id]}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t(`ai.provider.${id}`)}</p>
                  <p className="text-xs text-fg-subtle">{t(`ai.provider.${id}.hint`)}</p>
                </div>
                <span className={cn("text-xs font-medium", s?.ok ? "text-success" : "text-fg-subtle")} data-testid={`ai-status-${id}`}>
                  {s === undefined ? "…" : s.ok ? (s.model === "rules" || s.model === "cloud" ? t("ai.ready") : s.model) : t(`ai.state.${s.reason}`)}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 grid gap-3 border-t border-hairline pt-4 sm:grid-cols-2">
          <Field label={t("ai.lan.url")}>
            <Input value={settings.lan.baseUrl} placeholder="http://localhost:11434/v1" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              maxLength={300} onChange={(e) => saveAiSettings({ lan: { ...settings.lan, baseUrl: e.target.value } })} />
          </Field>
          <Field label={t("ai.lan.model")}>
            <Input value={settings.lan.model} placeholder="llama3.1:8b" autoCapitalize="none" autoCorrect="off" spellCheck={false}
              maxLength={200} onChange={(e) => saveAiSettings({ lan: { ...settings.lan, model: e.target.value } })} />
          </Field>
        </div>
        <p className="mt-1 text-xs text-fg-subtle">{t("ai.lan.hint")}</p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button variant="glass" size="sm" isDisabled={testing || !validLanUrl(settings.lan.baseUrl)} onPress={() => void test()}>{t("ai.test")}</Button>
          <div>
            <p className="mb-1 text-xs font-medium text-fg-muted">{t("ai.webgpu")}</p>
            <Segmented label={t("ai.webgpu")} value={settings.webgpuEnabled ? "on" : "off"} onChange={(v) => saveAiSettings({ webgpuEnabled: v === "on" })}
              options={[{ value: "off", label: t("ai.switch.off") }, { value: "on", label: t("ai.switch.on") }]} />
          </div>
        </div>
      </Card>

      <Card className="mt-5" data-testid="ai-privacy">
        <CardHeader title={t("ai.privacy")} />
        <p className="text-sm leading-relaxed text-fg-muted">{t("ai.privacyHint")}</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-105 text-sm">
            <thead>
              <tr className="text-left text-[11px] tracking-[0.04em] text-fg-subtle uppercase">
                <th className="py-2 pr-3 font-semibold">{t("ai.area")}</th>
                {AI_MODEL_PROVIDERS.map((p) => <th key={p} className="px-2 py-2 text-center font-semibold">{t(`ai.provider.${p}`)}</th>)}
              </tr>
            </thead>
            <tbody>
              {AI_AREAS.map((area) => (
                <tr key={area} className="border-t border-hairline">
                  <th scope="row" className="py-2.5 pr-3 text-left font-normal">{t(`ai.area.${area}`)}</th>
                  {AI_MODEL_PROVIDERS.map((p) => (
                    <td key={p} className="px-2 py-2.5 text-center">
                      <button type="button" role="checkbox" aria-checked={settings.areas[area].includes(p)}
                        aria-label={t("ai.areaToggle", { area: t(`ai.area.${area}`), provider: t(`ai.provider.${p}`) })}
                        onClick={() => toggleArea(area, p)}
                        className={cn("inline-grid size-6 place-items-center rounded-md border transition-colors",
                          settings.areas[area].includes(p) ? "border-accent bg-accent text-white" : "border-hairline bg-bg-elevated text-transparent hover:text-fg-subtle")}
                        data-testid={`ai-area-${area}-${p}`}>
                        <Check className="size-3.5" weight="bold" />
                      </button>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4">
          <div className="min-w-0">
            <p className="text-sm font-medium">{t("ai.backup")}</p>
            <p className="mt-0.5 text-xs text-fg-subtle">{t("ai.backupHint")}</p>
          </div>
          <Segmented label={t("ai.backup")} value={settings.backupExamples ? "on" : "off"} onChange={(v) => saveAiSettings({ backupExamples: v === "on" })}
            options={[{ value: "off", label: t("ai.switch.off") }, { value: "on", label: t("ai.switch.on") }]} />
        </div>
      </Card>

      <AiEvals examples={examples} />
    </>
  );
}

/** Evals z praxe: acceptance by task and provider, plus a blind compare of two providers. */
function AiEvals({ examples }: { examples: AiExample[] }) {
  const t = useT();
  const scores = useMemo(() => exampleScores(examples), [examples]);
  const candidates = useMemo(() => compareCandidates(examples), [examples]);
  const [a, setA] = useState<AiModelProviderId>("lan");
  const [b, setB] = useState<AiModelProviderId>("cloud");
  const [pairs, setPairs] = useState<{ example: AiExample; sides: [{ provider: AiModelProviderId; text: string }, { provider: AiModelProviderId; text: string }] }[]>([]);
  const [results, setResults] = useState<(AiModelProviderId | "tie")[]>([]);
  const [index, setIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [compareError, setCompareError] = useState(false);
  const aWins = results.filter((r) => r === a).length;
  const bWins = results.filter((r) => r === b).length;
  const pair = pairs[index];

  const run = async () => {
    setRunning(true);
    setCompareError(false);
    setResults([]);
    setIndex(0);
    try {
      const settings = readAiSettings();
      const signal = AbortSignal.timeout(120_000);
      const picked = candidates.slice(0, 5);
      const out: typeof pairs = [];
      for (const example of picked) {
        // Never send a saved prompt to a provider its data area doesn't allow; a one-sided pair is no comparison.
        const allowed = settings.areas[example.area] ?? [];
        if (!allowed.includes(a) || !allowed.includes(b)) continue;
        const [ta, tb] = await Promise.all([
          allowed.includes(a) ? rerunExample(example.input, a, settings, signal).catch(() => "") : Promise.resolve(""),
          allowed.includes(b) ? rerunExample(example.input, b, settings, signal).catch(() => "") : Promise.resolve(""),
        ]);
        if (!ta || !tb) continue;
        const sides = shuffled([{ provider: a, text: ta }, { provider: b, text: tb }]);
        out.push({ example, sides: [sides[0], sides[1]] as typeof pairs[number]["sides"] });
      }
      if (!out.length) setCompareError(true);
      setPairs(out);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Card className="mt-5" data-testid="ai-evals">
      <CardHeader title={t("ai.evals")} icon={<Sparkle />} />
      <p className="text-sm leading-relaxed text-fg-muted">{t("ai.evalsHint")}</p>

      {scores.length === 0 ? (
        <p className="mt-4 text-sm text-fg-muted" data-testid="ai-evals-empty">{t("ai.noExamples")}</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-hairline" data-testid="ai-evals-table">
          <table className="w-full min-w-80 text-sm">
            <thead className="bg-fill text-left text-[11px] tracking-[0.04em] text-fg-subtle uppercase">
              <tr>
                <th className="px-3.5 py-2 font-semibold">{t("ai.eval.task")}</th>
                <th className="px-3.5 py-2 font-semibold">{t("ai.eval.provider")}</th>
                <th className="px-3.5 py-2 text-right font-semibold">{t("ai.eval.kept")}</th>
              </tr>
            </thead>
            <tbody>
              {scores.map((s) => (
                <tr key={`${s.task}:${s.provider}`} className="border-t border-hairline">
                  <td className="px-3.5 py-2">{t(`ai.task.${s.task}`)}</td>
                  <td className="px-3.5 py-2">{s.provider === "template" ? t("ai.provider.rules") : (AI_PROVIDER_IDS as readonly string[]).includes(s.provider) ? t(`ai.provider.${s.provider as AiProviderId}`) : s.provider}</td>
                  <td className="px-3.5 py-2 text-right">
                    <span className="mr-2 inline-block w-20 align-middle"><ProgressBar label={`${t(`ai.task.${s.task}`)} · ${s.provider === "template" ? t("ai.provider.rules") : (AI_PROVIDER_IDS as readonly string[]).includes(s.provider) ? t(`ai.provider.${s.provider as AiProviderId}`) : s.provider}`} value={s.total ? s.kept / s.total : 0} /></span>
                    {s.kept}/{s.total}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-5 border-t border-hairline pt-4">
        <p className="text-sm font-medium">{t("ai.compare")}</p>
        <p className="mt-0.5 text-xs text-fg-subtle">{t("ai.compareHint")}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t("ai.compare.a")}>
            <Select value={a} onChange={(e) => setA(e.target.value as AiModelProviderId)}>
              {AI_MODEL_PROVIDERS.map((p) => <option key={p} value={p}>{t(`ai.provider.${p}`)}</option>)}
            </Select>
          </Field>
          <Field label={t("ai.compare.b")}>
            <Select value={b} onChange={(e) => setB(e.target.value as AiModelProviderId)}>
              {AI_MODEL_PROVIDERS.map((p) => <option key={p} value={p}>{t(`ai.provider.${p}`)}</option>)}
            </Select>
          </Field>
        </div>
        <Button className="mt-3" variant="glass" size="sm" isDisabled={running || a === b || candidates.length === 0} onPress={() => void run()}>{t("ai.compareRun")}</Button>
        {compareError && <p className="mt-2 flex items-center gap-1.5 text-xs text-danger"><WarningCircle />{t("ai.compareFailed")}</p>}

        {pair && results.length < pairs.length && (
          <div className="mt-4" data-testid="ai-compare-pair">
            <p className="text-xs font-medium text-fg-muted">{t("ai.compareProgress", { i: index + 1, n: pairs.length })}</p>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {pair.sides.map((side, i) => (
                <div key={i} className="rounded-xl bg-fill p-3">
                  <p className="text-xs font-semibold text-fg-subtle">{i === 0 ? "A" : "B"}</p>
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm">{side.text}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button variant="glass" size="sm" onPress={() => { setResults([...results, pair.sides[0].provider]); setIndex(index + 1); }}>A</Button>
              <Button variant="glass" size="sm" onPress={() => { setResults([...results, pair.sides[1].provider]); setIndex(index + 1); }}>B</Button>
              <Button variant="ghost" size="sm" onPress={() => { setResults([...results, "tie"]); setIndex(index + 1); }}>{t("ai.compareTie")}</Button>
            </div>
          </div>
        )}
        {pairs.length > 0 && results.length >= pairs.length && (
          <p className="mt-4 text-sm" data-testid="ai-compare-result">
            {t("ai.compareResult", { a: t(`ai.provider.${a}`), aWins, b: t(`ai.provider.${b}`), bWins, ties: results.length - aWins - bWins })}
          </p>
        )}
      </div>
    </Card>
  );
}
