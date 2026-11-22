import { addDays } from "@/lib/dates";
import { offerStage } from "@/lib/offers";
import type { Offer } from "@/lib/types";

export const FOLLOW_UP_DAYS = 7;

/** A sent, still-valid quote with no answer for a week deserves a nudge. */
export function needsFollowUp(offer: Offer, today: string) {
  return offer.status === "sent" && !!offer.sentAt && addDays(offer.sentAt.slice(0, 10), FOLLOW_UP_DAYS) <= today && offerStage(offer, today) !== "expired";
}
