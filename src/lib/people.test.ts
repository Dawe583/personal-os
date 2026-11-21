import { describe, expect, it } from "vitest";
import { dueToReachOut, initials, isBirthday, nextBirthday, nextReachOut, touchesPerWeek, upcomingBirthdays, warmth } from "./people";
import type { Contact } from "./types";

const contact = (over: Partial<Contact> = {}): Contact => ({ id: "c", name: "Eva Dvořáková", circle: "friends", touches: [], createdAt: "2026-01-01T09:00:00.000Z", updatedAt: "2026-01-01T09:00:00.000Z", ...over });

describe("people", () => {
  it("accepts real birthdays with or without a year", () => {
    expect(isBirthday("1994-03-15")).toBe(true);
    expect(isBirthday("02-29")).toBe(true);
    expect(isBirthday("1995-02-29")).toBe(false);
    expect(isBirthday("13-01")).toBe(false);
    expect(isBirthday("1994-3-15")).toBe(false);
  });

  it("finds the next birthday and the age it brings, moving 29 February to the 28th", () => {
    expect(nextBirthday("1994-03-15", "2026-03-15")).toEqual({ on: "2026-03-15", inDays: 0, turns: 32 });
    expect(nextBirthday("1994-03-15", "2026-03-16")).toMatchObject({ on: "2027-03-15", turns: 33 });
    expect(nextBirthday("02-29", "2026-02-01")).toEqual({ on: "2026-02-28", inDays: 27 });
    expect(nextBirthday("02-29", "2027-12-31")).toMatchObject({ on: "2028-02-29" });
  });

  it("schedules reach-outs from the last touch, or from when the contact was added", () => {
    expect(nextReachOut(contact())).toBeUndefined();
    expect(nextReachOut(contact({ every: 7 }))).toBe("2026-01-08");
    const c = contact({ every: 7, touches: [{ id: "a", on: "2026-02-03", kind: "call" }, { id: "b", on: "2026-02-10", kind: "meet" }] });
    expect(nextReachOut(c)).toBe("2026-02-17");
    expect(warmth(c, "2026-02-17")).toBe(0.5);
    expect(warmth(c, "2026-03-30")).toBe(0);
    const due = dueToReachOut([c, contact({ id: "d", name: "Al", every: 30 }), contact({ id: "e", name: "Bo" })], "2026-02-20");
    expect(due.map((x) => [x.contact.id, x.overdue])).toEqual([["d", 20], ["c", 3]]);
  });

  it("lists birthdays coming up and counts touches per week", () => {
    const people = [contact({ id: "a", name: "A", birthday: "05-02" }), contact({ id: "b", name: "B", birthday: "1990-05-10" }), contact({ id: "c", name: "C" })];
    expect(upcomingBirthdays(people, "2026-05-01", 7).map((x) => x.contact.id)).toEqual(["a"]);
    const touched = contact({ touches: [{ id: "1", on: "2026-05-01", kind: "call" }, { id: "2", on: "2026-04-25", kind: "call" }, { id: "3", on: "2026-04-24", kind: "call" }] });
    expect(touchesPerWeek([touched], "2026-05-01", 3)).toEqual([0, 1, 2]);
    expect(initials("eva  dvořáková")).toBe("ED");
  });
});
