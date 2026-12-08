"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { dictionary, loadLocale, subscribeLocales } from "./locale-loader";
import { en, type MessageKey } from "./locales/en";
import { THEME_KEY, useStore } from "./store";
import type { Locale } from "./types";

if (typeof window !== "undefined") {
  try {
    const saved = JSON.parse(localStorage.getItem(THEME_KEY) ?? "{}")?.locale;
    if (saved === "cs") void loadLocale(saved);
  } catch {}
}

export type TFunction = (key: MessageKey, vars?: Record<string, string | number>) => string;

export function translate(locale: Locale, key: MessageKey, vars?: Record<string, string | number>): string {
  const template = dictionary(locale)?.[key] ?? en[key] ?? key;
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
  const loaded = useSyncExternalStore(subscribeLocales, () => dictionary(locale) !== undefined, () => locale === "en");
  // Before the workspace loads, the locale is only the default; hydrate() fetches the real one itself.
  const settled = useStore((s) => s.hydrated || s.needsWorkspaceChoice || s.saveStatus === "readError");
  useEffect(() => {
    if (settled && !loaded) void loadLocale(locale);
  }, [settled, loaded, locale]);
  // Before the workspace settles, render in the server's locale (cs) so the client's first paint always matches SSR; the real locale applies once hydration finishes.
  const shown = settled ? locale : "cs";
  return useCallback((key, vars) => translate(shown, key, vars), [shown]);
}
