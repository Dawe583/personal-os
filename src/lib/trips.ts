import { addDays, dayKey } from "./dates";
import { fold } from "./domain";
import type { CsvValue } from "./csv";
import type { TaxRules } from "./taxes/types";
import type { DayKey, Doc, ID } from "./types";

/** Pure rules of the Vehicle logbook (Kniha jízd): business share, the CZK deduction and the audit-ready export. */

export const VEHICLE_FUELS = ["petrol", "diesel", "lpg", "electric", "hybrid"] as const;
export type VehicleFuel = (typeof VEHICLE_FUELS)[number];

export const TRIP_PURPOSES = ["business", "private", "commute"] as const;
export type TripPurpose = (typeof TRIP_PURPOSES)[number];

export interface Vehicle {
  id: ID;
  /** "Octavia 1.6" — what the owner calls the car. */
  name: string;
  plate?: string;
  fuel: VehicleFuel;
  /** A "vehicle" Asset, when the car is also tracked in Majetek. */
  assetId?: ID;
}

export interface Trip {
  id: ID;
  vehicleId: ID;
  date: DayKey;
  from: string;
  to: string;
  /** Integer kilometres; user-entered or the odometer delta. */
  km: number;
  odometerStart?: number;
  odometerEnd?: number;
  purpose: TripPurpose;
  jobId?: ID;
  clientId?: ID;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export const MAX_VEHICLES = 200;
export const MAX_TRIPS = 50_000;
const MAX_KM = 10_000_000;
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown, max = 2000): v is string => typeof v === "string" && v.length <= max && !v.includes("\0");
const id = (v: unknown): v is string => text(v, 100) && !!v.trim();
const optional = (v: unknown, check: (v: unknown) => boolean) => v === undefined || check(v);
const isDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !v.startsWith("0000") && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const isInstant = (v: unknown): v is string => typeof v === "string" && Number.isFinite(Date.parse(v));
const isKm = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0 && v <= MAX_KM;
const isOdometer = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_KM;

/** Shared boundary for backups and store actions. */
export function validVehicle(v: unknown): v is Vehicle {
  return obj(v) && id(v.id) && text(v.name, 200) && !!v.name.trim()
    && (VEHICLE_FUELS as readonly string[]).includes(v.fuel as string)
    && optional(v.plate, (s: unknown) => text(s, 20))
    && optional(v.assetId, id);
}

/** Shared boundary for backups and store actions. Odometer delta wins over a hand-entered km. */
export function validTrip(v: unknown): v is Trip {
  return obj(v) && id(v.id) && id(v.vehicleId) && isDay(v.date)
    && text(v.from, 200) && !!v.from.trim() && text(v.to, 200) && !!v.to.trim()
    && isKm(v.km)
    && optional(v.odometerStart, isOdometer) && optional(v.odometerEnd, isOdometer)
    && (TRIP_PURPOSES as readonly string[]).includes(v.purpose as string)
    && optional(v.jobId, id) && optional(v.clientId, id)
    && optional(v.note, (n: unknown) => text(n, 2000))
    && isInstant(v.createdAt) && isInstant(v.updatedAt);
}

export interface TripPeriod {
  /** Inclusive DayKey bounds; an open side matches everything. */
  from?: DayKey;
  to?: DayKey;
}

const inPeriod = (t: Trip, period: TripPeriod) => (!period.from || t.date >= period.from) && (!period.to || t.date <= period.to);

/** Trips of one vehicle inside a period, oldest first. */
export function tripsOf(trips: Trip[], vehicleId: ID, period: TripPeriod = {}): Trip[] {
  return trips.filter((t) => t.vehicleId === vehicleId && inPeriod(t, period)).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
}

const businessKmOf = (trips: Trip[]) => trips.reduce((sum, t) => sum + (t.purpose === "business" ? t.km : 0), 0);

/**
 * Business km ÷ total km, in percent with one decimal — the ratio the tax office applies
 * to vehicle costs under actual expenses. Commuting counts toward the total, not business.
 * 0 when the vehicle has no logged kilometres.
 */
export function businessShare(trips: Trip[], vehicleId: ID, period: TripPeriod = {}): number {
  const list = tripsOf(trips, vehicleId, period);
  const total = list.reduce((sum, t) => sum + t.km, 0);
  if (total === 0) return 0;
  return Math.round((businessKmOf(list) / total) * 1000) / 10;
}

export type MileageRules = NonNullable<TaxRules["mileage"]>;

/** The minor-units cost of one trip: km × (base rate + the vehicle's fuel component). `undefined` without a rule file. */
export function tripCostMinor(trip: Trip, vehicle: Vehicle | undefined, mileage: MileageRules | undefined): number | undefined {
  if (!mileage) return undefined;
  const fuel = vehicle ? mileage.fuelPerKmMinor[vehicle.fuel] : 0;
  return trip.km * (mileage.basePerKmMinor + fuel);
}

/** Business kilometres of one year × the year's rates — the CZK deduction in minor units. `undefined` without a rule file. */
export function deductionAmount(trips: Trip[], vehicles: Vehicle[], mileage: MileageRules | undefined, year: number): number | undefined {
  if (!mileage) return undefined;
  const period = { from: `${year}-01-01`, to: `${year}-12-31` };
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  let sum = 0;
  for (const t of trips) {
    if (t.purpose !== "business" || !inPeriod(t, period)) continue;
    sum += tripCostMinor(t, byId.get(t.vehicleId), mileage) ?? 0;
  }
  return sum;
}

/** Previous trips matching the typed endpoints, newest first — the one-tap reuse suggestion. */
export function suggestRoute(trips: Trip[], from: string, to: string, limit = 5): Trip[] {
  const f = fold(from.trim());
  const t = fold(to.trim());
  if (!f && !t) return [];
  return trips
    .filter((trip) => (!f || fold(trip.from).includes(f)) && (!t || fold(trip.to).includes(t)))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

/** Months with logged trips, newest first — the month filter's options. */
export function tripMonths(trips: Trip[], vehicleId?: ID): string[] {
  return [...new Set(trips.filter((t) => !vehicleId || t.vehicleId === vehicleId).map((t) => t.date.slice(0, 7)))].sort().reverse();
}

/** Years with logged trips, newest first — the year summary's options. */
export function tripYears(trips: Trip[]): number[] {
  return [...new Set(trips.map((t) => Number(t.date.slice(0, 4))))].sort((a, b) => b - a);
}

export interface VehicleYearStats {
  vehicle: Vehicle;
  totalKm: number;
  businessKm: number;
  /** businessShare for the year. */
  share: number;
  /** CZK deduction in minor units; `undefined` without a rule file. */
  deductMinor?: number;
  trips: number;
}

/** Per-vehicle year totals for the annual summary. */
export function yearStats(trips: Trip[], vehicles: Vehicle[], mileage: MileageRules | undefined, year: number): VehicleYearStats[] {
  const period = { from: `${year}-01-01`, to: `${year}-12-31` };
  return vehicles
    .map((vehicle) => {
      const list = tripsOf(trips, vehicle.id, period);
      const totalKm = list.reduce((sum, t) => sum + t.km, 0);
      const businessKm = businessKmOf(list);
      return {
        vehicle,
        totalKm,
        businessKm,
        share: businessShare(trips, vehicle.id, period),
        deductMinor: mileage ? list.reduce((sum, t) => sum + (t.purpose === "business" ? (tripCostMinor(t, vehicle, mileage) ?? 0) : 0), 0) : undefined,
        trips: list.length,
      };
    })
    .filter((s) => s.trips > 0);
}

/** The logbook CSV rows an accountant or the tax office accepts, header first. */
export function exportLogbook(trips: Trip[], vehicles: Vehicle[], period: TripPeriod = {}): CsvValue[][] {
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  const items = trips.filter((t) => inPeriod(t, period)).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  return [
    ["date", "vehicle", "plate", "from", "to", "km", "odometer_start", "odometer_end", "purpose", "note"],
    ...items.map((t) => {
      const vehicle = byId.get(t.vehicleId);
      return [t.date, vehicle?.name ?? "", vehicle?.plate ?? "", t.from, t.to, t.km, t.odometerStart, t.odometerEnd, t.purpose, t.note ?? ""];
    }),
  ];
}

/** Business share of an asset: km across every vehicle linked to it, so shared assets get one stable share. */
export function assetBusinessShare(trips: Trip[], vehicles: Vehicle[], assetId: ID, period: TripPeriod = {}): number {
  const ids = new Set(vehicles.filter((v) => v.assetId === assetId).map((v) => v.id));
  const list = trips.filter((t) => ids.has(t.vehicleId) && inPeriod(t, period));
  const total = list.reduce((sum, t) => sum + t.km, 0);
  if (total === 0) return 0;
  return Math.round((businessKmOf(list) / total) * 1000) / 10;
}

/** Deductible expenses linked to an asset, scaled to its business share — Taxes' actual-expenses input. */
export function vehicleExpenseMinor(expenses: { date: DayKey; assetId?: ID; totalMinor: number; currency: string; deductible: boolean }[], trips: Trip[], vehicles: Vehicle[], assetId: ID, year: number): number {
  const share = assetBusinessShare(trips, vehicles, assetId, { from: `${year}-01-01`, to: `${year}-12-31` });
  return expenses
    .filter((e) => e.deductible && e.assetId === assetId && e.currency === "CZK" && e.date.startsWith(`${year}-`))
    .reduce((sum, e) => sum + Math.round((e.totalMinor * share) / 100), 0);
}

/** The private-use part of an asset-linked expense: the amount not claimed as business. Taxes subtracts it when the expense was already booked in full. */
export function vehiclePrivateMinor(expense: { totalMinor: number }, trips: Trip[], vehicles: Vehicle[], assetId: ID, year: number): number {
  const share = assetBusinessShare(trips, vehicles, assetId, { from: `${year}-01-01`, to: `${year}-12-31` });
  return expense.totalMinor - Math.round((expense.totalMinor * share) / 100);
}

/** The drive cost shown on a job card: sum of its business trips at the year's rates. */
export function jobDriveMinor(trips: Trip[], vehicles: Vehicle[], mileage: MileageRules | undefined, jobId: ID): { km: number; minor?: number } {
  const byId = new Map(vehicles.map((v) => [v.id, v]));
  let km = 0;
  let minor = 0;
  for (const t of trips) {
    if (t.jobId !== jobId || t.purpose !== "business") continue;
    km += t.km;
    minor += tripCostMinor(t, byId.get(t.vehicleId), mileage) ?? 0;
  }
  return { km, minor: mileage ? minor : undefined };
}

export interface VehicleReminder {
  doc: Doc;
  vehicle?: Vehicle;
}

/**
 * Vehicle documents (STK, insurance) expiring inside `horizon` days, matched to a vehicle
 * by its plate or a name token — the "STK on Octavia in 30 days" Studio signal.
 */
export function vehicleReminders(documents: Doc[], vehicles: Vehicle[], today: DayKey = dayKey(), horizon = 45): VehicleReminder[] {
  const end = addDays(today, horizon);
  return documents
    .filter((d) => d.kind === "vehicle" && !!d.expires && d.expires >= today && d.expires <= end)
    .map((doc) => {
      const text = fold(`${doc.title} ${doc.number ?? ""}`);
      const vehicle = vehicles.find((v) => (v.plate && text.includes(fold(v.plate))) || v.name.split(/\s+/).some((part) => part.length >= 3 && text.includes(fold(part))));
      return { doc, vehicle };
    })
    .sort((a, b) => a.doc.expires!.localeCompare(b.doc.expires!));
}

/** Business trips without an odometer reading — the "unlogged odometer readings" Studio signal. */
export function unloggedOdometer(trips: Trip[]): Trip[] {
  return trips.filter((t) => t.purpose === "business" && (t.odometerStart === undefined || t.odometerEnd === undefined));
}
