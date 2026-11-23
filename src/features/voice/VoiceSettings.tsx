"use client";

import { useState } from "react";
import { Button, Card, CardHeader, Field, Input, Segmented, Select, Textarea } from "@/components/ui/primitives";
import { Plus, FileSignature, Trash } from "@/components/icons";
import { useLocale, useT } from "@/lib/i18n";
import { MAX_BANNED, MAX_BANNED_LEN, MAX_SAMPLES_PER_KIND, MAX_TEMPLATE_BODY, MAX_VOICE_TEXT, VOICE_KINDS, addVoiceSample, defaultVoiceProfile, removeVoiceSample, type VoiceKind, type VoiceProfile, type VoiceSampleKind } from "@/lib/voice";
import type { Locale } from "@/lib/types";
import { useStore } from "@/lib/store";
import { readVoiceCloudToken, writeVoiceCloudToken } from "./cloudToken";
import { toast } from "sonner";

/** Settings → My style: the one VoiceProfile, its templates and samples. */
export function VoiceCard() {
  const t = useT();
  const appLocale = useLocale();
  const profile = useStore((s) => s.voice[0]);
  const [kind, setKind] = useState<VoiceKind>("inquiry_reply");
  const [sampleKind, setSampleKind] = useState<VoiceSampleKind>("general");
  const [sampleText, setSampleText] = useState("");

  if (!profile) {
    return (
      <Card data-testid="voice-card">
        <CardHeader title={t("voice.title")} icon={<FileSignature />} />
        <p className="text-sm leading-relaxed text-fg-muted">{t("voice.hint")}</p>
        <Button className="mt-4" variant="glass" onPress={() => useStore.getState().saveVoice(defaultVoiceProfile(appLocale))}>{t("voice.create")}</Button>
        <CloudToken />
      </Card>
    );
  }
  return <VoiceEditor profile={profile} appLocale={appLocale} kind={kind} setKind={setKind} sampleKind={sampleKind} setSampleKind={setSampleKind} sampleText={sampleText} setSampleText={setSampleText} />;
}

/** The one place the cloud access token lives; the draft panels just use it. */
function CloudToken() {
  const t = useT();
  const [value, setValue] = useState(() => readVoiceCloudToken());
  const [saved, setSaved] = useState(() => !!readVoiceCloudToken());
  const commit = (next: string) => {
    writeVoiceCloudToken(next);
    setValue(next);
    setSaved(!!next.trim());
    if (next.trim()) toast.success(t("voice.tokenSaved"));
  };
  return (
    <div className="mt-4 border-t border-hairline pt-4">
      <Field label={t("assistant.cloud.token")}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-40 flex-1">
            <Input type="password" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={128} value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
          <Button variant="glass" size="sm" isDisabled={!value.trim() || value === (saved ? readVoiceCloudToken() : "")} onPress={() => commit(value)}>{t("voice.tokenSave")}</Button>
          {saved && <Button variant="ghost" size="sm" onPress={() => commit("")}>{t("voice.tokenClear")}</Button>}
        </div>
      </Field>
      <p className="mt-1 text-xs text-fg-subtle">{t("voice.tokenHint")}</p>
    </div>
  );
}

function VoiceEditor({ profile, appLocale, kind, setKind, sampleKind, setSampleKind, sampleText, setSampleText }: {
  profile: VoiceProfile; appLocale: string; kind: VoiceKind; setKind: (k: VoiceKind) => void;
  sampleKind: VoiceSampleKind; setSampleKind: (k: VoiceSampleKind) => void;
  sampleText: string; setSampleText: (v: string) => void;
}) {
  const t = useT();
  const save = (patch: Partial<VoiceProfile>) => {
    useStore.getState().saveVoice({ ...profile, ...patch, updatedAt: new Date().toISOString() });
  };
  const template = profile.templates[kind];
  const addSample = () => {
    useStore.getState().saveVoice(addVoiceSample(profile, { kind: sampleKind, text: sampleText, source: "pasted" }));
    setSampleText("");
    toast.success(t("voice.sampleSaved"));
  };

  return (
    <>
      <Card data-testid="voice-card">
        <CardHeader title={t("voice.title")} icon={<FileSignature />} />
        <p className="text-sm leading-relaxed text-fg-muted">{t("voice.hint")}</p>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium text-fg-muted">{t("voice.address")}</p>
            <Segmented label={t("voice.address")} value={profile.address} onChange={(v) => save({ address: v })}
              options={[{ value: "informal", label: t("voice.address.informal") }, { value: "formal", label: t("voice.address.formal") }]} />
          </div>
          <div>
            <p className="mb-2 text-xs font-medium text-fg-muted">{t("voice.length")}</p>
            <Segmented label={t("voice.length")} value={profile.length} onChange={(v) => save({ length: v })}
              options={(["short", "medium", "long"] as const).map((v) => ({ value: v, label: t(`voice.length.${v}`) }))} />
          </div>
          <Field label={t("voice.greeting")}>
            <Input maxLength={MAX_VOICE_TEXT} value={profile.greeting ?? ""} placeholder={t("voice.greetingHint")} onChange={(e) => save({ greeting: e.target.value || undefined })} />
          </Field>
          <Field label={t("voice.signOff")}>
            <Input maxLength={MAX_VOICE_TEXT} value={profile.signOff ?? ""} placeholder={t("voice.signOffHint")} onChange={(e) => save({ signOff: e.target.value || undefined })} />
          </Field>
        </div>
        <Field label={t("voice.banned")} className="mt-4">
          <Textarea rows={2} maxLength={MAX_BANNED * MAX_BANNED_LEN} key={profile.updatedAt} defaultValue={profile.banned.join("\n")} placeholder={t("voice.bannedHint")}
            onBlur={(e) => save({ banned: e.target.value.split("\n").map((b) => b.trim()).filter(Boolean).slice(0, MAX_BANNED) })} />
        </Field>
        <CloudToken />
      </Card>

      <Card className="mt-5" data-testid="voice-templates">
        <CardHeader title={t("voice.templates")} />
        <p className="text-sm leading-relaxed text-fg-muted">{t("voice.templatesHint")}</p>
        <div className="mt-4">
          <Segmented label={t("voice.templates")} value={kind} onChange={setKind}
            options={VOICE_KINDS.map((k) => ({ value: k, label: t(`voice.kind.${k}`) }))} />
        </div>
        <Field label={t("voice.templateBody")} className="mt-4">
          <Textarea rows={6} maxLength={MAX_TEMPLATE_BODY} value={template.body} data-testid="voice-template-body"
            onChange={(e) => save({ templates: { ...profile.templates, [kind]: { ...template, body: e.target.value } } })} />
        </Field>
        <p className="mt-2 text-xs text-fg-subtle">{t("voice.templateVars")}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label={t("voice.localeOverride")}>
            <Select value={template.locale ?? ""} onChange={(e) => save({ templates: { ...profile.templates, [kind]: { ...template, locale: (e.target.value || undefined) as Locale | undefined } } })}>
              <option value="">{t("voice.overrideDefault", { locale: appLocale === "cs" ? "Čeština" : "English" })}</option>
              <option value="cs">Čeština</option>
              <option value="en">English</option>
            </Select>
          </Field>
          <Field label={t("voice.addressOverride")}>
            <Select value={template.address ?? ""} onChange={(e) => save({ templates: { ...profile.templates, [kind]: { ...template, address: (e.target.value || undefined) as "formal" | "informal" | undefined } } })}>
              <option value="">{t(`voice.address.${profile.address}`)}</option>
              <option value="informal">{t("voice.address.informal")}</option>
              <option value="formal">{t("voice.address.formal")}</option>
            </Select>
          </Field>
        </div>
      </Card>

      <Card className="mt-5" data-testid="voice-samples">
        <CardHeader title={t("voice.samples")} />
        <p className="text-sm leading-relaxed text-fg-muted">{t("voice.samplesHint", { max: MAX_SAMPLES_PER_KIND })}</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[10rem_1fr]">
          <Field label={t("voice.sampleKind")}>
            <Select value={sampleKind} onChange={(e) => setSampleKind(e.target.value as VoiceSampleKind)}>
              <option value="general">{t("voice.kind.general")}</option>
              {VOICE_KINDS.map((k) => <option key={k} value={k}>{t(`voice.kind.${k}`)}</option>)}
            </Select>
          </Field>
          <Field label={t("voice.sampleText")}>
            <Textarea rows={3} maxLength={4000} value={sampleText} placeholder={t("voice.samplePlaceholder")} onChange={(e) => setSampleText(e.target.value)} />
          </Field>
        </div>
        <Button className="mt-3" variant="glass" size="sm" isDisabled={!sampleText.trim()} onPress={addSample}><Plus />{t("voice.addSample")}</Button>
        <ul className="mt-4 space-y-2" data-testid="voice-sample-list">
          {profile.samples.length === 0 && <li className="text-sm text-fg-muted">{t("voice.noSamples")}</li>}
          {profile.samples.map((s) => (
            <li key={s.id} className="flex items-start gap-2 rounded-xl bg-fill p-3">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-medium text-fg-muted">{t(`voice.kind.${s.kind}`)} · {t(`voice.source.${s.source}`)}</p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{s.text}</p>
              </div>
              <Button isIconOnly size="sm" variant="ghost" aria-label={t("voice.deleteSample")} onPress={() => save({ samples: removeVoiceSample(profile, s.id).samples })}><Trash /></Button>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
