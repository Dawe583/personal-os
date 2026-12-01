import type { Page } from "@playwright/test";

/** Freeze calendar dates only. Playwright 1.58's clock also replaces performance
 * and RAF across navigations, unlike document.timeline. Motion's native exit
 * animations can then start seconds in the future on slower runners. */
export async function freezeDate(page: Page, date: Date) {
  await page.addInitScript((instant) => {
    const NativeDate = Date;
    const now = () => instant;
    window.Date = new Proxy(NativeDate, {
      construct(target, args, newTarget) {
        return Reflect.construct(target, args.length ? args : [instant], newTarget);
      },
      apply() { return new NativeDate(instant).toString(); },
      get(target, property, receiver) {
        return property === "now" ? now : Reflect.get(target, property, receiver);
      },
    });
  }, date.getTime());
}
