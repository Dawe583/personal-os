import { describe, expect, it } from "vitest";
import { captureEntry, captureLinkTemplate, captureNote, MAX_LINK_TEXT, readCaptureLink } from "./capture-link";

const today = "2026-11-20";
const read = (query: string) => readCaptureLink(new URLSearchParams(query));

describe("readCaptureLink", () => {
  it("saves a Shortcuts text at once as a task", () => {
    expect(read("text=Call%20Anna%20friday%20!!")).toEqual({ kind: "task", text: "Call Anna friday !!", url: undefined, auto: true });
    expect(read("kind=note&text=Idea")).toMatchObject({ kind: "note", auto: true });
    expect(read("kind=inbox&text=Idea")).toMatchObject({ kind: "inbox", auto: true });
  });

  it("opens the editor for an empty link or a share", () => {
    expect(read("")).toMatchObject({ text: "", auto: false });
    expect(read("title=Article&text=Worth%20reading&url=https%3A%2F%2Fexample.com%2Fa")).toEqual({
      kind: "note", text: "Article\nWorth reading", url: "https://example.com/a", auto: false,
    });
  });

  it("reads a lone shared link in text as the url and ignores other schemes", () => {
    expect(read("via=share&text=https%3A%2F%2Fexample.com")).toMatchObject({ kind: "note", text: "https://example.com/", url: "https://example.com/" });
    expect(read("text=https%3A%2F%2Fexample.com%2Fa")).toMatchObject({ kind: "note", text: "https://example.com/a", url: "https://example.com/a", auto: true });
    expect(read("title=x&url=javascript%3Aalert(1)")).toMatchObject({ url: undefined, kind: "task", text: "x" });
  });

  it("drops a title repeated in text and caps the length", () => {
    expect(read("title=Same&text=Same").text).toBe("Same");
    expect(read(`text=${"a".repeat(MAX_LINK_TEXT + 50)}`).text).toHaveLength(MAX_LINK_TEXT);
  });
});

describe("captureEntry", () => {
  it("reads a task through the natural-language parser and files it in a tagged project", () => {
    expect(captureEntry("Pay rent every month 1.12. !! #home", "task", today, [{ id: "p1", name: "Home" }])).toEqual({
      kind: "task",
      task: { title: "Pay rent", priority: 2, projectId: "p1", due: "2026-12-01", time: undefined, recurrence: "monthly" },
    });
    expect(captureEntry("Water plants", "task", today, [])).toMatchObject({ task: { title: "Water plants", due: today } });
    expect(captureEntry("Standup tomorrow 9:30", "task", today, [])).toMatchObject({ task: { title: "Standup", due: "2026-11-21", time: "09:30" } });
    expect(captureEntry("Water plants", "task", today, [], undefined, null)).toMatchObject({ task: { title: "Water plants", due: undefined } });
  });

  it("makes a note from the first line, the rest and its tags", () => {
    expect(captureEntry("Article\nRead later #web", "note", today, [], "https://example.com/")).toEqual({
      kind: "note", note: { title: "Article", body: "Read later #web", tags: ["web"], url: "https://example.com/" },
    });
  });
});

it("builds the Shortcuts link template", () => {
  const long = "x".repeat(130);
  expect(captureNote(long).body).toBe(long);
  expect(captureLinkTemplate("https://os.example")).toBe("https://os.example/capture?text=");
  expect(captureLinkTemplate("https://os.example", "note")).toBe("https://os.example/capture?kind=note&text=");
});
