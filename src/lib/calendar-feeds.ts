"use client";

import { get, update } from "idb-keyval";
import { create } from "zustand";
import { addDays, fromDayKey } from "./dates";
import type { DayKey } from "./types";
import { feedUrl, occurrences, parseFeed, type FeedEvent, type ParsedEvent } from "./ics-feed";
import { uid } from "./utils";

/** Subscribed iCalendar feeds. Their addresses are secrets, so they live only in this device's IndexedDB: never in app data, sync, backups or the assistant. */

const KEY = "personal-os:calendar-feeds:v1";
/** Feeds older than this refresh when Today opens. */
export const FEED_TTL_MS = 15 * 60_000;
export const FEED_COLORS = ["#0a84ff", "#30d158", "#ff9f0a", "#bf5af2", "#ff375f", "#64d2ff"];

export interface CalendarFeed {
  id: string;
  name: string;
  url: string;
  color: string;
  /** ISO time of the last good fetch; its events stay cached for offline use. */
  fetchedAt?: string;
  error?: "unreachable" | "invalid" | "private" | "not-calendar";
  events: ParsedEvent[];
}

export interface DayFeedEvent extends FeedEvent {
  feedId: string;
  color: string;
}

interface FeedState { feeds: CalendarFeed[]; loaded: boolean; refreshing: boolean }
export const useCalendarFeeds = create<FeedState>(() => ({ feeds: [], loaded: false, refreshing: false }));

/** Applies `change` to the stored list in one IndexedDB transaction, so another tab's edits since this one loaded are kept. */
async function save(change: (feeds: CalendarFeed[]) => CalendarFeed[]) {
  let next: CalendarFeed[] = [];
  await update<CalendarFeed[]>(KEY, (stored) => (next = change(Array.isArray(stored) ? stored : useCalendarFeeds.getState().feeds)));
  useCalendarFeeds.setState({ feeds: next });
}

export async function loadCalendarFeeds() {
  if (useCalendarFeeds.getState().loaded) return;
  const stored = await get<CalendarFeed[]>(KEY).catch(() => undefined);
  useCalendarFeeds.setState({ feeds: Array.isArray(stored) ? stored : [], loaded: true });
}

/** Fetches through the app's own route, which re-validates the address and refuses private hosts. */
async function download(url: string): Promise<ParsedEvent[] | CalendarFeed["error"]> {
  try {
    const res = await fetch("/api/calendar/feed", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }), cache: "no-store", signal: AbortSignal.timeout(25_000) });
    if (res.ok) return parseFeed(await res.text());
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    return error === "invalid url" ? "invalid" : error === "private address" ? "private" : error === "not a calendar" ? "not-calendar" : "unreachable";
  } catch {
    return "unreachable";
  }
}

export async function addCalendarFeed(input: string, name: string): Promise<CalendarFeed["error"] | undefined> {
  await loadCalendarFeeds();
  const url = feedUrl(input);
  if (!url) return "invalid";
  const events = await download(url);
  if (typeof events === "string" || !events) return events ?? "unreachable";
  const fallback = name.trim() || new URL(url).hostname.replace(/^www\./, "");
  await save((feeds) => [...feeds, { id: uid(), name: fallback, url, color: FEED_COLORS[feeds.length % FEED_COLORS.length], fetchedAt: new Date().toISOString(), events }]);
}

export async function removeCalendarFeed(id: string) {
  await save((feeds) => feeds.filter((f) => f.id !== id));
}

function needsRefresh(feed: CalendarFeed, now: number) {
  const age = feed.fetchedAt ? now - Date.parse(feed.fetchedAt) : Infinity;
  return !!feed.error || !(age >= 0 && age < FEED_TTL_MS);
}

/** Reading cached events is fine offline; promising a free opening needs a current calendar. */
export function planningEvents(day: DayKey, now: Date, online = navigator.onLine): DayFeedEvent[] | undefined {
  const { feeds, loaded, refreshing } = useCalendarFeeds.getState();
  if (!loaded || refreshing || (feeds.length && !online) || feeds.some((feed) => needsRefresh(feed, now.getTime()))) return;
  return feedEventsBetween(feeds, fromDayKey(day).getTime(), fromDayKey(addDays(day, 1)).getTime());
}

/** Refreshes stale feeds (all of them with `force`); a failed fetch keeps the cached events and records the error. */
export async function refreshCalendarFeeds(force = false) {
  await loadCalendarFeeds();
  const { feeds, refreshing } = useCalendarFeeds.getState();
  if (refreshing || !navigator.onLine) return;
  const now = Date.now();
  const stale = feeds.filter((feed) => force || needsRefresh(feed, now));
  if (!stale.length) return;
  useCalendarFeeds.setState({ refreshing: true });
  try {
    const results = new Map(await Promise.all(stale.map(async (f) => [f.id, await download(f.url)] as const)));
    await save((feeds) => feeds.map((f) => {
      const result = results.get(f.id);
      if (result === undefined) return f;
      return Array.isArray(result) ? { ...f, events: result, fetchedAt: new Date().toISOString(), error: undefined } : { ...f, error: result };
    }));
  } finally {
    useCalendarFeeds.setState({ refreshing: false });
  }
}

/** Every subscribed event overlapping the local day [from, to). */
export function feedEventsBetween(feeds: CalendarFeed[], from: number, to: number): DayFeedEvent[] {
  return feeds.flatMap((f) => occurrences(f.events, from, to).map((e) => ({ ...e, feedId: f.id, color: f.color })));
}
