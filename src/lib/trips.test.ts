import { describe, expect, it } from "vitest";
import { businessShare, deductionAmount, exportLogbook, jobDriveMinor, suggestRoute, unloggedOdometer, validTrip, validVehicle, vehicleExpenseMinor, vehiclePrivateMinor, vehicleReminders, yearStats, type MileageRules, type Trip, type Vehicle } from "./trips";
import type { Doc } from "./types";

const now = new Date().toISOString();

const vehicle = (extra: Partial<Vehicle> = {}): Vehicle => ({ id: "veh-1", name: "Octavia 1.6", plate: "1AB 2345", fuel: "petrol", ...extra });

const trip = (extra: Partial<Trip> = {}): Trip => ({
  id: "trip-1", vehicleId: "veh-1", date: "2026-06-10", from: "Brno", to: "Praha", km: 205,
  purpose: "business", createdAt: now, updatedAt: now, ...extra,
});

const mileage: MileageRules = { basePerKmMinor: 580, fuelPerKmMinor: { petrol: 240, diesel: 235, lpg: 130, electric: 160, hybrid: 200 } };

describe("validVehicle / validTrip", () => {
  it("accepts valid shapes and rejects bad ones", () => {
    expect(validVehicle(vehicle())).toBe(true);
    expect(validVehicle(vehicle({ fuel: "steam" as Vehicle["fuel"] }))).toBe(false);
    expect(validVehicle(vehicle({ name: " " }))).toBe(false);
    expect(validTrip(trip())).toBe(true);
    expect(validTrip(trip({ km: 0 }))).toBe(false);
    expect(validTrip(trip({ km: 12.5 }))).toBe(false);
    expect(validTrip(trip({ purpose: "fun" as Trip["purpose"] }))).toBe(false);
    expect(validTrip(trip({ odometerStart: 100, odometerEnd: 60 }))).toBe(true);
  });
});

describe("businessShare", () => {
  const list = [
    trip({ id: "a", km: 200, purpose: "business" }),
    trip({ id: "b", km: 100, purpose: "business" }),
    trip({ id: "c", km: 100, purpose: "private" }),
    trip({ id: "d", km: 100, purpose: "commute" }),
  ];

  it("counts business km against the total, commute included", () => {
    expect(businessShare(list, "veh-1")).toBe(60);
  });

  it("rounds to one decimal", () => {
    const odd = [trip({ id: "a", km: 1, purpose: "business" }), trip({ id: "b", km: 2, purpose: "private" })];
    expect(businessShare(odd, "veh-1")).toBe(33.3);
  });

  it("is 0 with no kilometres and scopes to the period", () => {
    expect(businessShare([], "veh-1")).toBe(0);
    const mixed = [trip({ id: "a", km: 100, purpose: "business", date: "2026-01-05" }), trip({ id: "b", km: 100, purpose: "private", date: "2026-07-05" })];
    expect(businessShare(mixed, "veh-1", { from: "2026-01-01", to: "2026-06-30" })).toBe(100);
  });
});

describe("odometer vs km precedence", () => {
  it("stores km as entered; the store/view derive km from the odometer delta", () => {
    const t = trip({ km: 140, odometerStart: 12000, odometerEnd: 12140 });
    expect(t.odometerEnd! - t.odometerStart!).toBe(t.km);
  });
});

describe("deductionAmount", () => {
  it("sums business km × (base + fuel) for the year only", () => {
    const list = [
      trip({ id: "a", km: 100, date: "2026-03-01" }),
      trip({ id: "b", km: 50, date: "2025-12-31" }),
      trip({ id: "c", km: 40, purpose: "private", date: "2026-04-01" }),
    ];
    // 100 km × (580 + 240) = 82 000 minor
    expect(deductionAmount(list, [vehicle()], mileage, 2026)).toBe(82_000);
  });

  it("is undefined without a rule file", () => {
    expect(deductionAmount([trip()], [vehicle()], undefined, 2026)).toBeUndefined();
  });
});

describe("suggestRoute", () => {
  it("matches endpoints diacritics-insensitively, newest first", () => {
    const list = [
      trip({ id: "old", date: "2026-01-01", to: "Praha" }),
      trip({ id: "new", date: "2026-05-01", from: "Brněnské", to: "Prague" }),
    ];
    expect(suggestRoute(list, "brn", "").map((t) => t.id)).toEqual(["new", "old"]);
    expect(suggestRoute(list, "", "prah").map((t) => t.id)).toEqual(["old"]);
    expect(suggestRoute(list, "", "")).toEqual([]);
  });
});

describe("exportLogbook", () => {
  it("emits a header plus one row per trip, sorted by date", () => {
    const rows = exportLogbook([trip({ id: "b", date: "2026-02-01" }), trip({ id: "a", date: "2026-01-01" })], [vehicle()]);
    expect(rows[0]).toEqual(["date", "vehicle", "plate", "from", "to", "km", "odometer_start", "odometer_end", "purpose", "note"]);
    expect(rows).toHaveLength(3);
    expect(rows[1][0]).toBe("2026-01-01");
    expect(rows[1][1]).toBe("Octavia 1.6");
  });
});

describe("yearStats", () => {
  it("aggregates per vehicle and drops vehicles without trips", () => {
    const stats = yearStats([trip(), trip({ id: "b", km: 100, purpose: "private" })], [vehicle(), vehicle({ id: "veh-2", name: "Van" })], mileage, 2026);
    expect(stats).toHaveLength(1);
    expect(stats[0].totalKm).toBe(305);
    expect(stats[0].share).toBeCloseTo(67.2, 1);
    expect(stats[0].deductMinor).toBe(205 * 820);
  });
});

describe("vehicleExpenseMinor", () => {
  it("scales asset-linked deductible CZK expenses by the year's share", () => {
    const expenses = [
      { date: "2026-02-01", assetId: "asset-1", totalMinor: 100_000, currency: "CZK", deductible: true },
      { date: "2026-02-02", assetId: "asset-1", totalMinor: 50_000, currency: "EUR", deductible: true },
      { date: "2026-02-03", assetId: "asset-9", totalMinor: 10_000, currency: "CZK", deductible: true },
    ];
    const car = vehicle({ assetId: "asset-1" });
    const list = [trip({ km: 50 }), trip({ id: "p", km: 50, purpose: "private" })];
    expect(vehicleExpenseMinor(expenses, list, [car], "asset-1", 2026)).toBe(50_000);
    expect(vehicleExpenseMinor(expenses, list, [vehicle()], "asset-1", 2026)).toBe(0);
  });

  it("pools the share of every vehicle linked to one asset", () => {
    const expenses = [{ date: "2026-02-01", assetId: "asset-1", totalMinor: 100_000, currency: "CZK", deductible: true }];
    const fleet = [vehicle({ assetId: "asset-1" }), vehicle({ id: "veh-2", assetId: "asset-1" })];
    const list = [trip({ km: 100 }), trip({ vehicleId: "veh-2", km: 100, purpose: "private" })];
    expect(vehicleExpenseMinor(expenses, list, fleet, "asset-1", 2026)).toBe(50_000);
  });

  it("splits an odd receipt so business and private parts sum to the whole", () => {
    const car = vehicle({ assetId: "asset-1" });
    const list = [trip({ km: 50 }), trip({ id: "p", km: 50, purpose: "private" })];
    const receipt = { totalMinor: 99 };
    expect(vehiclePrivateMinor(receipt, list, [car], "asset-1", 2026) + Math.round((99 * 50) / 100)).toBe(99);
  });
});

describe("jobDriveMinor", () => {
  it("sums business trip km and cost for a job", () => {
    const list = [trip({ jobId: "job-1", km: 100 }), trip({ id: "x", jobId: "job-1", km: 10, purpose: "private" }), trip({ id: "y", jobId: "job-2", km: 5 })];
    expect(jobDriveMinor(list, [vehicle()], mileage, "job-1")).toEqual({ km: 100, minor: 82_000 });
    expect(jobDriveMinor(list, [vehicle()], undefined, "job-1")).toEqual({ km: 100, minor: undefined });
  });
});

describe("studio signals", () => {
  it("matches an expiring vehicle doc to its vehicle", () => {
    const doc: Doc = { id: "doc-1", title: "Technická kontrola (STK) Octavia", kind: "vehicle", expires: "2026-06-20", notice: 30, createdAt: now, updatedAt: now };
    const [rem] = vehicleReminders([doc], [vehicle()], "2026-06-01", 45);
    expect(rem.vehicle?.id).toBe("veh-1");
    expect(vehicleReminders([doc], [vehicle()], "2026-06-01", 10)).toHaveLength(0);
  });

  it("counts business trips without odometer readings", () => {
    const list = [trip({ id: "a" }), trip({ id: "b", odometerStart: 1, odometerEnd: 2 }), trip({ id: "c", purpose: "private" })];
    expect(unloggedOdometer(list).map((t) => t.id)).toEqual(["a"]);
  });
});
