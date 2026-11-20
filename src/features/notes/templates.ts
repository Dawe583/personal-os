import { findNoteByTitle } from "@/lib/domain";
import type { DayKey, Locale, Note } from "@/lib/types";

/** One-click starting points for a new note, written in the language the app is set to. */

export const TEMPLATE_IDS = ["daily", "meeting", "project", "trade"] as const;
export type TemplateId = (typeof TEMPLATE_IDS)[number];

export interface NoteDraft {
  title: string;
  body: string;
  tags: string[];
}

const TEMPLATES: Record<TemplateId, Record<Locale, (day: DayKey) => NoteDraft>> = {
  daily: {
    en: (day) => ({
      title: `Daily note ${day}`,
      tags: ["daily"],
      body: ["## Top 3", "- [ ] ", "- [ ] ", "- [ ] ", "", "## Notes", "", "", "## Wins", "- ", "", "## Tomorrow", "- "].join("\n"),
    }),
    cs: (day) => ({
      title: `Denní poznámka ${day}`,
      tags: ["denní"],
      body: ["## Top 3", "- [ ] ", "- [ ] ", "- [ ] ", "", "## Poznámky", "", "", "## Co se povedlo", "- ", "", "## Zítra", "- "].join("\n"),
    }),
  },
  meeting: {
    en: (day) => ({
      title: `Meeting ${day}`,
      tags: ["meeting"],
      body: [`**Date:** ${day}`, "**Attendees:** ", "", "## Agenda", "1. ", "", "## Notes", "", "", "## Decisions", "- ", "", "## Action items", "- [ ] "].join("\n"),
    }),
    cs: (day) => ({
      title: `Schůzka ${day}`,
      tags: ["schůzka"],
      body: [`**Datum:** ${day}`, "**Účastníci:** ", "", "## Program", "1. ", "", "## Zápis", "", "", "## Rozhodnutí", "- ", "", "## Úkoly", "- [ ] "].join("\n"),
    }),
  },
  project: {
    en: () => ({
      title: "Project brief",
      tags: ["project"],
      body: ["## Goal", "", "", "## Why now", "", "", "## Scope", "- In: ", "- Out: ", "", "## Milestones", "- [ ] ", "", "## Risks", "- ", "", "## Links", "- "].join("\n"),
    }),
    cs: () => ({
      title: "Zadání projektu",
      tags: ["projekt"],
      body: ["## Cíl", "", "", "## Proč teď", "", "", "## Rozsah", "- Ano: ", "- Ne: ", "", "## Milníky", "- [ ] ", "", "## Rizika", "- ", "", "## Odkazy", "- "].join("\n"),
    }),
  },
  trade: {
    en: (day) => ({
      title: `Trade journal ${day}`,
      tags: ["trading"],
      body: [
        `**Date:** ${day}`,
        "**Instrument:** ",
        "**Direction:** long / short",
        "**Timeframe:** ",
        "",
        "## Setup and reason to enter",
        "",
        "",
        "## Plan",
        "| | Price |",
        "| --- | --- |",
        "| Entry | |",
        "| Stop-loss | |",
        "| Target | |",
        "",
        "**Risk:** ",
        "**Position size:** ",
        "",
        "## Result",
        "**P/L:** ",
        "",
        "## What went well",
        "- ",
        "",
        "## What to improve",
        "- ",
      ].join("\n"),
    }),
    cs: (day) => ({
      title: `Obchodní deník ${day}`,
      tags: ["obchodování"],
      body: [
        `**Datum:** ${day}`,
        "**Instrument:** ",
        "**Směr:** nákup / prodej",
        "**Časový rámec:** ",
        "",
        "## Situace a důvod vstupu",
        "",
        "",
        "## Plán",
        "| | Cena |",
        "| --- | --- |",
        "| Vstup | |",
        "| Stop-loss | |",
        "| Cíl | |",
        "",
        "**Riziko:** ",
        "**Velikost pozice:** ",
        "",
        "## Výsledek",
        "**Zisk/ztráta:** ",
        "",
        "## Co se povedlo",
        "- ",
        "",
        "## Co zlepšit",
        "- ",
      ].join("\n"),
    }),
  },
};

export function buildTemplate(id: TemplateId, locale: Locale, day: DayKey): NoteDraft {
  return TEMPLATES[id][locale](day);
}

/** `title`, or `title (2)`, `title (3)`… when a note already answers to it, so `[[links]]` stay unambiguous. */
export function uniqueTitle(notes: Note[], title: string): string {
  if (!findNoteByTitle(notes, title)) return title;
  let n = 2;
  while (findNoteByTitle(notes, `${title} (${n})`)) n++;
  return `${title} (${n})`;
}

const LOCALES: Locale[] = ["cs", "en"];

/**
 * What picking a template does. There is one daily note per day, so picking it again opens today's, also when it
 * was started in the other language; every other template starts a new note under a title no other note has.
 */
export function fromTemplate(notes: Note[], id: TemplateId, locale: Locale, day: DayKey): { existing: Note } | { draft: NoteDraft } {
  const draft = buildTemplate(id, locale, day);
  const dailyTitles = [draft.title, ...LOCALES.map((l) => buildTemplate("daily", l, day).title)];
  const existing = id === "daily" ? dailyTitles.map((title) => findNoteByTitle(notes, title)).find(Boolean) : undefined;
  return existing ? { existing } : { draft: { ...draft, title: uniqueTitle(notes, draft.title) } };
}
