import { addDays } from "./dates";
import { dayKeyInZone, freeSlots, type BookingRule, type Meeting, type MeetingKind } from "./meetings";
import { supabase, syncConfigured, SYNC_KEY, SYNC_URL } from "./sync/supabase";
import type { Task } from "./types";

export interface Availability {
  kind: MeetingKind;
  minutes: number;
  zone: string;
  version: string;
  day: string;
  min_day: string;
  max_day: string;
  slots: string[];
}

export interface PublishedPage {
  id: string;
  rule_id: string;
  slug: string;
  zone: string;
  published: boolean;
  expires_at: string;
}

export interface BookingRequest {
  id: string;
  page_id: string;
  kind: MeetingKind;
  starts_at: string;
  ends_at: string;
  guest_name: string;
  guest_email: string;
}

export interface BookingDashboard {
  pages: PublishedPage[];
  requests: BookingRequest[];
}

type BookingHold = Pick<BookingRequest, "id" | "starts_at" | "ends_at">;
export const BOOKING_REQUEST_PAGE_SIZE = 100;

const publicLink = /^([a-z0-9]+(?:-[a-z0-9]+)*)--([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
export const bookingPageId = (path: string) => path.length <= 98 ? publicLink.exec(path)?.[2] : undefined;
export const bookingPagePath = (page: Pick<PublishedPage, "slug" | "id">) => `/meet/${page.slug}--${page.id}`;

export function bookingSnapshot(rule: BookingRule, meetings: Meeting[], tasks: Task[], zone: string, now = new Date(), holds: BookingHold[] = []) {
  const today = dayKeyInZone(now, zone);
  const last = addDays(today, Math.min(90, rule.horizonDays));
  const held = new Map(holds.map((hold) => [hold.id, hold]));
  const busy = meetings.filter((meeting) => {
    const hold = held.get(meeting.id);
    if (meeting.source !== "booking" || !hold) return true;
    const start = Date.parse(meeting.startsAt);
    return start !== Date.parse(hold.starts_at) || start + meeting.minutes * 60_000 !== Date.parse(hold.ends_at);
  });
  return {
    p_rule: rule.id,
    p_slug: rule.slug,
    p_kind: rule.kind,
    p_minutes: rule.minutes,
    p_buffer: rule.bufferMinutes,
    p_zone: zone,
    p_last_day: last,
    p_slots: freeSlots(rule, busy, tasks, today, last, now, zone).map((ms) => new Date(ms).toISOString()),
  };
}

let publicClient: ReturnType<typeof supabase> | undefined;
function guestClient() {
  publicClient ??= import("@supabase/supabase-js").then(({ createClient }) => createClient(SYNC_URL, SYNC_KEY, {
    auth: { persistSession: false, detectSessionInUrl: false, autoRefreshToken: false, storageKey: "personal-os-guest-booking" },
  }));
  return publicClient;
}

export async function getAvailability(page: string, day?: string): Promise<Availability | null> {
  if (!syncConfigured) return null;
  const db = await guestClient();
  const { data, error } = await db.rpc("booking_availability", { p_page: page, p_day: day });
  if (error) throw error;
  return data;
}

export async function reserveBooking(page: string, version: string, slot: string, name: string, email: string, attempt: string): Promise<"booked" | "taken" | "unavailable" | "invalid" | "limit"> {
  const db = await guestClient();
  const { data, error } = await db.rpc("booking_reserve", { p_page: page, p_version: version, p_start: slot, p_name: name, p_email: email, p_attempt: attempt });
  if (error) throw error;
  return data;
}

export async function bookingDashboard(offset = 0): Promise<BookingDashboard> {
  const { data, error } = await (await supabase()).rpc("booking_dashboard", { p_offset: offset });
  if (error) throw error;
  return data;
}

export async function bookingPublishingHolds(): Promise<BookingHold[]> {
  const { data, error } = await (await supabase()).rpc("booking_publishing_holds");
  if (error) throw error;
  return data;
}

export async function publishBooking(snapshot: ReturnType<typeof bookingSnapshot>) {
  const { error } = await (await supabase()).rpc("booking_publish", snapshot);
  if (error) throw error;
}

export async function pauseBooking(page: string) {
  const { error } = await (await supabase()).rpc("booking_pause", { p_page: page });
  if (error) throw error;
}

export async function declineBooking(request: string) {
  const { error } = await (await supabase()).rpc("booking_decline", { p_request: request });
  if (error) throw error;
}
