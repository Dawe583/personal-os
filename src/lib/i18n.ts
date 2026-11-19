"use client";

import { useCallback } from "react";
import { cs } from "./locales/cs";
import { en, type MessageKey } from "./locales/en";
import { useStore } from "./store";
import type { Locale } from "./types";

const DICTS: Record<Locale, Record<MessageKey, string>> = { en, cs };

export type TFunction = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = DICTS[locale][key] ?? en[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? `{${name}}`));
}

/** Czech has three plural forms (1, 2-4, 5+); English uses the first two. */
export function plural(locale: Locale, n: number, forms: [string, string, string]): string {
  if (locale === "cs") return n === 1 ? forms[0] : n >= 2 && n <= 4 ? forms[1] : forms[2];
  return n === 1 ? forms[0] : forms[1];
}

export function useLocale(): Locale {
  return useStore((s) => s.settings.locale);
}

export function useT(): TFunction {
  const locale = useLocale();
  return useCallback((key, vars) => translate(locale, key, vars), [locale]);
}
