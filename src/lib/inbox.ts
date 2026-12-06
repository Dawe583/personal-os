import type { ID } from "./types";

export const MAX_INBOX_ITEMS = 1000;
export const MAX_INBOX_TEXT = 2000;
export const MAX_INBOX_URL = 2000;
export const INBOX_SOURCES = ["manual", "capture", "share", "scan"] as const;
export const INBOX_TARGETS = ["task", "note", "expense", "meeting", "contact", "document"] as const;
export const INBOX_STATUSES = ["open", "filed", "archived"] as const;

export type InboxSource = (typeof INBOX_SOURCES)[number];
export type InboxTarget = (typeof INBOX_TARGETS)[number];
export type InboxStatus = (typeof INBOX_STATUSES)[number];

/** One unprocessed capture waiting for a deliberate filing decision. */
export interface InboxItem {
  id: ID;
  text: string;
  url?: string;
  source: InboxSource;
  status: InboxStatus;
  createdAt: string;
  updatedAt: string;
  filedAt?: string;
  targetType?: InboxTarget;
  targetId?: ID;
}

const record = (value: unknown): Record<string, unknown> | undefined =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const filled = (value: unknown, max: number): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= max;
const timestamp = (value: unknown): value is string => typeof value === "string" && value.length <= 30 && Number.isFinite(Date.parse(value));
const validUrl = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= MAX_INBOX_URL && !/\s/.test(value);

export function validInboxItem(value: unknown): value is InboxItem {
  const item = record(value);
  return !!item
    && filled(item.id, 100)
    && filled(item.text, MAX_INBOX_TEXT)
    && (item.url === undefined || validUrl(item.url))
    && INBOX_SOURCES.some((source) => source === item.source)
    && INBOX_STATUSES.some((status) => status === item.status)
    && timestamp(item.createdAt)
    && timestamp(item.updatedAt)
    && Date.parse(item.updatedAt as string) >= Date.parse(item.createdAt as string)
    && (item.filedAt === undefined || timestamp(item.filedAt))
    && (item.targetType === undefined || INBOX_TARGETS.some((target) => target === item.targetType))
    && (item.targetId === undefined || filled(item.targetId, 100))
    && ((item.targetType === undefined) === (item.targetId === undefined));
}

export function createInboxItem(
  input: { text: string; url?: string; source?: InboxSource },
  id: ID,
  at: string,
): InboxItem | undefined {
  const item: InboxItem = {
    id,
    text: input.text.trim(),
    ...(input.url?.trim() ? { url: input.url.trim() } : {}),
    source: input.source ?? "manual",
    status: "open",
    createdAt: at,
    updatedAt: at,
  };
  return validInboxItem(item) ? item : undefined;
}

export function fileInboxItem(item: InboxItem, targetType: InboxTarget, targetId: ID, at: string): InboxItem | undefined {
  if (item.status !== "open") return undefined;
  const filed: InboxItem = { ...item, status: "filed", targetType, targetId, filedAt: at, updatedAt: at };
  return validInboxItem(filed) ? filed : undefined;
}

export function archiveInboxItem(item: InboxItem, at: string): InboxItem | undefined {
  if (item.status === "archived") return undefined;
  const archived: InboxItem = { ...item, status: "archived", updatedAt: at };
  return validInboxItem(archived) ? archived : undefined;
}

export function reopenInboxItem(item: InboxItem, at: string): InboxItem | undefined {
  if (item.status === "open") return undefined;
  const { filedAt: _filedAt, targetType: _targetType, targetId: _targetId, ...rest } = item;
  const opened: InboxItem = { ...rest, status: "open", updatedAt: at };
  return validInboxItem(opened) ? opened : undefined;
}

/** The triage queue, newest captures first. */
export function openInboxItems(items: InboxItem[]): InboxItem[] {
  return items.filter((item) => item.status === "open").sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
