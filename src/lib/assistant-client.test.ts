import { afterEach, describe, expect, it, vi } from "vitest";
import { askModel } from "./assistant-client";
import type { ChatMessage } from "./types";

const chat: ChatMessage[] = [{ id: "m", role: "user", content: "Question", source: "model", createdAt: "" }];
afterEach(() => vi.unstubAllGlobals());

describe("cloud note context payload", () => {
  it("sends only supplied notes, strips other fields and enforces note limits", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ reply: "Answer" }));
    vi.stubGlobal("fetch", fetchMock);
    const selected = { title: "a".repeat(201), body: "b".repeat(6001), id: "not transmitted", tags: ["private"] };
    await askModel(chat, "en", "token", new AbortController().signal, Array.from({ length: 6 }, () => selected));
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.notes).toEqual(Array.from({ length: 5 }, () => ({ title: "a".repeat(200), body: "b".repeat(6000) })));
    expect(payload.messages).toEqual([{ role: "user", content: "Question" }]);
  });

  it("omits notes for an empty selection and excludes local chat", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ reply: "Answer" }));
    vi.stubGlobal("fetch", fetchMock);
    await askModel([...chat, { ...chat[0], source: "local", content: "Private local text" }], "cs", "token", new AbortController().signal);
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload).toEqual({ locale: "cs", messages: [{ role: "user", content: "Question" }] });
  });
});
