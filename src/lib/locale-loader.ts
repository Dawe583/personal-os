import { en, type MessageKey } from "./locales/en";
import type { Locale } from "./types";

export type Dictionary = Record<MessageKey, string>;

/** English ships with the app as the fallback; other dictionaries load on demand so a user only downloads the language they use. */
const DICTS: Partial<Record<Locale, Dictionary>> = { en };
/* A tiny synchronous subset for the first paint, before the full Czech dictionary finishes its deferred import. */
const BOOTSTRAP: Record<Locale, Partial<Record<MessageKey, string>>> = {
  en: { "shell.opening": en["shell.opening"] },
  cs: { "shell.opening": "Připravuji tvůj pracovní prostor" },
};
const LOADERS: Record<Locale, () => Promise<Dictionary>> = {
  en: async () => en,
  cs: () => import("./locales/cs").then((m) => m.cs),
};
const pending = new Map<Locale, Promise<void>>();
const listeners = new Set<() => void>();

export const dictionary = (locale: Locale): Dictionary | undefined => DICTS[locale];
export const bootstrapMessage = (locale: Locale, key: MessageKey): string | undefined => BOOTSTRAP[locale][key];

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
