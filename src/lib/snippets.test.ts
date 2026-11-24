import { describe, expect, it } from "vitest";
import { bodyParts, copyText, missingValues, fillPlaceholders, frecency, guessKind, normalizeTags, placeholders, searchSnippets, snippetTags, validSnippet, type Snippet } from "./snippets";

const now = Date.parse("2026-11-24T12:00:00Z");
const snip = (over: Partial<Snippet>): Snippet => ({ id: over.title ?? "x", title: "x", kind: "text", body: "body", tags: [], pinned: false, uses: 0, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z", ...over });

describe("snippets", () => {
  it("validates snippets", () => {
    expect(validSnippet(snip({ tags: ["git", "c++"], language: "ts", lastUsedAt: "2026-11-02T00:00:00Z" }))).toBe(true);
    expect(validSnippet(snip({ body: " " }))).toBe(false);
    expect(validSnippet(snip({ kind: "x" as never }))).toBe(false);
    expect(validSnippet(snip({ tags: ["a", "a"] }))).toBe(false);
    expect(validSnippet(snip({ tags: ["has space"] }))).toBe(false);
    expect(validSnippet(snip({ uses: -1 }))).toBe(false);
  });

  it("normalizes tags", () => {
    expect(normalizeTags("#Git, docker  git bad/tag")).toEqual(["git", "docker"]);
  });

  it("finds and fills placeholders with defaults", () => {
    const body = "git push {{remote=origin}} {{ branch }} && echo {{branch}} {{missing}}";
    expect(placeholders(body)).toEqual([{ name: "remote", fallback: "origin" }, { name: "branch" }, { name: "missing" }]);
    expect(fillPlaceholders(body, { branch: "main", remote: "" })).toBe("git push origin main && echo main {{missing}}");
  });

  it("strips prompt markers from commands only", () => {
    expect(copyText({ kind: "command", body: "$ ls\n$ cd {{dir}}" }, { dir: "/tmp" })).toBe("ls\ncd /tmp");
    expect(copyText({ kind: "text", body: "$ 5" })).toBe("$ 5");
  });

  it("decays usage with time", () => {
    expect(frecency(snip({ uses: 8, lastUsedAt: "2026-11-24T12:00:00Z" }), now)).toBe(8);
    expect(frecency(snip({ uses: 8, lastUsedAt: "2026-11-10T12:00:00Z" }), now)).toBeCloseTo(4);
    expect(frecency(snip({}), now)).toBe(0);
  });

  it("ranks title matches, tags, body and pins", () => {
    const list = [
      snip({ title: "Reset git branch", body: "git reset --hard", tags: ["git"] }),
      snip({ title: "Docker cleanup", body: "docker system prune", tags: ["docker"] }),
      snip({ title: "Summarize email", kind: "prompt", body: "Summarize the git log" }),
      snip({ title: "Pinned note", pinned: true }),
    ];
    expect(searchSnippets(list, { query: "git" }, now).map((s) => s.title)).toEqual(["Reset git branch", "Summarize email"]);
    expect(searchSnippets(list, { query: "dkr cln" }, now)[0].title).toBe("Docker cleanup");
    expect(searchSnippets(list, { query: "reset hard" }, now).map((s) => s.title)).toEqual(["Reset git branch"]);
    expect(searchSnippets(list, {}, now)[0].title).toBe("Pinned note");
    expect(searchSnippets(list, { kind: "prompt" }, now)).toHaveLength(1);
    expect(searchSnippets(list, { tag: "docker" }, now)[0].title).toBe("Docker cleanup");
    expect(searchSnippets(list, { query: "příliš" }, now)).toEqual([]);
  });

  it("counts tags and guesses kinds", () => {
    expect(snippetTags([snip({ tags: ["a", "b"] }), snip({ tags: ["b"] })])).toEqual([{ tag: "b", count: 2 }, { tag: "a", count: 1 }]);
    expect(guessKind("git status")).toBe("command");
    expect(guessKind("const a = 1;")).toBe("code");
    expect(guessKind("You are a helpful editor. Fix {{text}}")).toBe("prompt");
    expect(guessKind("export function f(ms = {{ms=300}}) {\n  return ms;\n}")).toBe("code");
    expect(guessKind("Translate {{text}} to Czech")).toBe("prompt");
    expect(guessKind("Wi-Fi password is on the fridge")).toBe("text");
  });
});

describe("bodyParts", () => {
  it("splits text around placeholders", () => {
    expect(bodyParts("Hi {{name}}, see {{ when = today }}!")).toEqual([
      { text: "Hi " },
      { name: "name", raw: "{{name}}" },
      { text: ", see " },
      { name: "when", fallback: "today", raw: "{{ when = today }}" },
      { text: "!" },
    ]);
    expect(bodyParts("plain")).toEqual([{ text: "plain" }]);
  });
});

describe("review edge cases", () => {
  it("never reads inherited properties as values", () => {
    expect(fillPlaceholders("{{constructor=Widget}} {{__proto__=x}}", {})).toBe("Widget x");
    expect(missingValues("{{toString}}", {})).toEqual(["toString"]);
  });
  it("leaves JSX object braces alone", () => {
    const body = "<p style={{ color }}>{{label}}</p>";
    expect(placeholders(body)).toEqual([{ name: "label" }]);
    expect(copyText({ kind: "code", body }, { label: "Hi" })).toBe("<p style={{ color }}>Hi</p>");
  });
  it("ignores blank placeholder names", () => {
    expect(placeholders("{{ }} {{name}}")).toEqual([{ name: "name" }]);
    expect(missingValues("{{ }} {{name}}", {})).toEqual(["name"]);
    expect(fillPlaceholders("{{ }} {{name}}", { name: "x" })).toBe("{{ }} x");
  });

  it("lists blank fields without a default", () => {
    expect(missingValues("{{a}} {{b=1}} {{c}}", { a: "x", c: "  " })).toEqual(["c"]);
  });
  it("keeps a filled value's leading $ in commands", () => {
    expect(copyText({ kind: "command", body: "$ echo hi\n{{price}}" }, { price: "$ 25" })).toBe("echo hi\n$ 25");
  });
  it("matches accented tags", () => {
    const now = Date.parse("2026-11-24T12:00:00Z");
    const s = { id: "1", title: "Rozpočet", kind: "text" as const, body: "x", tags: ["výdaje"], pinned: false, uses: 0, createdAt: "2026-11-01T00:00:00Z", updatedAt: "2026-11-01T00:00:00Z" };
    expect(searchSnippets([s], { query: "#výdaje" }, now)).toHaveLength(1);
  });
});
