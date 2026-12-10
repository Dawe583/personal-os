import { describe, expect, it } from "vitest";
import { packageClientText, validServicePackage, type ServicePackage } from "./service-packages";

const pkg: ServicePackage = {
  id: "synthetic-package",
  name: "Synthetic service",
  description: "A test-only service package",
  currency: "CZK",
  priceMinor: 120_000,
  deliveryDays: 10,
  scope: "Review and summary",
  priceFloorMinor: 100_000,
  deliveryChecklist: ["Confirm scope", "Deliver summary"],
  evidenceTemplate: "Save the approved summary",
  sourceOfferIds: [],
  createdAt: "2026-12-10T00:00:00.000Z",
  updatedAt: "2026-12-10T00:00:00.000Z",
};

describe("service package playbooks", () => {
  it("validates optional playbook data while accepting existing package records", () => {
    const legacy = { ...pkg };
    delete (legacy as Partial<ServicePackage>).priceFloorMinor;
    delete (legacy as Partial<ServicePackage>).deliveryChecklist;
    delete (legacy as Partial<ServicePackage>).evidenceTemplate;

    expect(validServicePackage(legacy)).toBe(true);
    expect(validServicePackage(pkg)).toBe(true);
    expect(validServicePackage({ ...pkg, priceFloorMinor: pkg.priceMinor + 1 })).toBe(false);
    expect(validServicePackage({ ...pkg, deliveryChecklist: [""] })).toBe(false);
    expect(validServicePackage({ ...pkg, evidenceTemplate: "x".repeat(4001) })).toBe(false);
  });

  it("copies delivery steps into client text but keeps internal price and evidence private", () => {
    const text = packageClientText(pkg, "en");
    expect(text).toContain("Delivery steps:\n- Confirm scope\n- Deliver summary");
    expect(text).not.toContain("Minimum price");
    expect(text).not.toContain("Save the approved summary");
  });
});
