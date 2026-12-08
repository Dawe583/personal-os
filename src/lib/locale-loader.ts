import { cs } from "./locales/cs";
import { en, type MessageKey } from "./locales/en";
import type { Locale } from "./types";

export type Dictionary = Record<MessageKey, string>;

/* Both dictionaries ship synchronously: the Czech-first product must render identical Czech on server and client from the very first paint, and a deferred dictionary caused hydration mismatches in every chrome string. */
const DICTS: Partial<Record<Locale, Dictionary>> = { en, cs };
const LOADERS: Record<Locale, () => Promise<Dictionary>> = {
  en: async () => en,
  cs: () => import("./locales/cs").then((m) => m.cs),
};
const pending = new Map<Locale, Promise<void>>();
const listeners = new Set<() => void>();

export const dictionary = (locale: Locale): Dictionary | undefined => DICTS[locale];

/** Resolves once the locale's dictionary is available; never rejects, so a failed fetch leaves English in place and retries next time. */
export function loadLocale(locale: Locale): Promise<void> {
  if (DICTS[locale]) return Promise.resolve();
  let load = pending.get(locale);
  if (!load) {
    load = LOADERS[locale]()
      .then((dict) => {
        DICTS[locale] = dict;
        listeners.forEach((listener) => listener());
      })
      .catch(() => {})
      .finally(() => pending.delete(locale));
    pending.set(locale, load);
  }
  return load;
}

export function subscribeLocales(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
