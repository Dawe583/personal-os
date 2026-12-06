import { describe, expect, it } from "vitest";
import { createBackup, parseBackup, summarizeBackup } from "./backup";
import { archiveInboxItem, createInboxItem, fileInboxItem, openInboxItems, reopenInboxItem, validInboxItem } from "./inbox";
import { emptyData } from "./seed";

const at = "2026-12-06T12:00:00.000Z";

describe("inbox items", () => {
  it("creates trimmed open captures and validates their shape", () => {
    const item = createInboxItem({ text: "  Call the accountant  ", url: "https://example.com/receipt", source: "share" }, "in1", at)!;
    expect(item).toMatchObject({ id: "in1", text: "Call the accountant", source: "share", status: "open" });
    expect(validInboxItem(item)).toBe(true);
    expect(createInboxItem({ text: " " }, "in2", at)).toBeUndefined();
    expect(createInboxItem({ text: "Bad link", url: "https://example.com/a b" }, "in2", at)).toBeUndefined();
  });

  it("files, archives and reopens without keeping stale filing metadata", () => {
    const item = createInboxItem({ text: "Book a dentist" }, "in1", at)!;
    const later = "2026-12-06T12:05:00.000Z";
    const filed = fileInboxItem(item, "task", "t1", later)!;
    expect(filed).toMatchObject({ status: "filed", targetType: "task", targetId: "t1", filedAt: later });
    expect(fileInboxItem(filed, "note", "n1", later)).toBeUndefined();
    const archived = archiveInboxItem(filed, later)!;
    expect(archived.status).toBe("archived");
    const reopened = reopenInboxItem(archived, later)!;
    expect(reopened).toMatchObject({ status: "open" });
    expect(reopened.targetId).toBeUndefined();
    expect(reopened.filedAt).toBeUndefined();
  });

  it("returns only open items newest first", () => {
    const older = createInboxItem({ text: "Older" }, "in1", "2026-12-05T12:00:00.000Z")!;
    const newer = createInboxItem({ text: "Newer" }, "in2", at)!;
    const filed = fileInboxItem(newer, "note", "n1", at)!;
    expect(openInboxItems([older, filed]).map((item) => item.id)).toEqual(["in1"]);
    expect(openInboxItems([older, newer]).map((item) => item.id)).toEqual(["in2", "in1"]);
  });

  it("restores inbox history and accepts earlier backups without it", () => {
    const item = fileInboxItem(createInboxItem({ text: "Pay invoice" }, "in1", at)!, "task", "t1", at)!;
    const backup = createBackup({ ...emptyData(), inbox: [item] });
    expect(parseBackup(JSON.stringify(backup)).data.inbox).toEqual([item]);
    expect(summarizeBackup(backup.data).inbox).toBe(1);
    expect(parseBackup(JSON.stringify({ ...backup, version: 32, data: { ...backup.data, inbox: undefined } })).data.inbox).toEqual([]);
    expect(() => parseBackup(JSON.stringify({ ...backup, data: { ...backup.data, inbox: [item, item] } }))).toThrow(/inbox/);
  });
});
