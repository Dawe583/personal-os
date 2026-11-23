import type { Locator } from "@playwright/test";

// The shared DateInput/TimeInput components render React Aria segmented
// fields (role="group" with day/month/year or hour/minute spinbuttons), not
// native inputs, so specs fill them the way a user types them.

// The inner group holding the segments and the hidden serialized input.
export function dateValue(field: Locator) {
  return field.getByRole("group").first();
}

// "YYYY-MM-DD" -> "DD/MM/YYYY", the en-GB rendering the tests run under.
export function fmtDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

async function typeSegment(field: Locator, type: string, value: string) {
  await dateValue(field).locator(`[data-type="${type}"]`).pressSequentially(value);
}

export async function fillDate(field: Locator, iso: string) {
  const [year, month, day] = iso.split("-");
  await typeSegment(field, "day", String(Number(day)));
  await typeSegment(field, "month", String(Number(month)));
  await typeSegment(field, "year", year);
}

export async function fillTime(field: Locator, hm: string) {
  const [hour, minute] = hm.split(":");
  await typeSegment(field, "hour", String(Number(hour)));
  await typeSegment(field, "minute", String(Number(minute)));
}
