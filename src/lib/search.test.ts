import { describe, expect, it } from "vitest";
import { searchEverywhere } from "./search";
import { emptyData, seedData } from "./seed";
import type { Contact } from "./types";
import type { Snippet } from "./snippets";

const at = "2026-11-01T00:00:00Z";
const person = (id: string, name: string, over: Partial<Contact> = {}): Contact => ({ id, name, circle: "friends", touches: [], createdAt: at, updatedAt: at, ...over });
const snippet = (id: string, title: string, body: string): Snippet => ({ id, title, kind: "command", body, tags: ["git"], pinned: false, uses: 0, createdAt: at, updatedAt: at });

describe("searchEverywhere", () => {
  const data = {
    ...emptyData(),
    people: [person("p1", "Eva Dvořák", { email: "eva@example.com" }), person("p2", "Adam Novák", { notes: "met at the git meetup" })],
    snippets: [snippet("s1", "Git push tags", "git push origin main --tags")],
  };

  it("returns nothing for an empty query", () => {
    expect(searchEverywhere(data, "  ")).toEqual([]);
  });

  it("ignores case and diacritics and links people to their detail", () => {
    const [group] = searchEverywhere(data, "dvorak");
    expect(group).toEqual([expect.objectContaining({ kind: "person", id: "p1", sub: "eva@example.com", href: "/people?id=p1" })]);
  });

  it("needs every word and ranks title hits above body hits", () => {
    expect(searchEverywhere(data, "eva zzz")).toEqual([]);
    const groups = searchEverywhere(data, "git");
    expect(groups.map((g) => g[0].kind)).toEqual(["snippet", "person"]);
    expect(groups[0][0].href).toBe("/snippets?id=s1");
  });

  it("searches across the sample data's modules and caps each group", () => {
    const sample = seedData("en", new Date("2026-11-24T12:00:00Z"));
    const kinds = new Set(searchEverywhere(sample, "a", 2).flatMap((g) => { expect(g.length).toBeLessThanOrEqual(2); return g.map((h) => h.kind); }));
    expect(kinds.size).toBeGreaterThan(5);
  });
});
