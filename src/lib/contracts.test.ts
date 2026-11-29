import { describe, expect, it } from "vitest";
import { activeContracts, contractCashEvents, contractDeadlines, contractValue, obligationsDue, uncontractedJobs, validContract, type Contract, type ContractObligation } from "./contracts";
import type { Contact, Job } from "./types";

const now = new Date().toISOString();
const TODAY = "2026-06-01";

const obligation = (extra: Partial<ContractObligation> = {}): ContractObligation => ({ id: "obl-1", title: "Deliver monthly report", ...extra });

const contract = (extra: Partial<Contract> = {}): Contract => ({
  id: "ctr-1", clientId: "person-1", client: "Acme", title: "Acme retainer",
  kind: "maintenance", status: "active", obligations: [], jobIds: [], offerIds: [], docIds: [],
  createdAt: now, updatedAt: now, ...extra,
});

describe("validContract", () => {
  it("accepts a full contract and rejects bad shape", () => {
    expect(validContract(contract({ obligations: [obligation()], valueMinor: 5_000_000, currency: "CZK", valueKind: "monthly" }))).toBe(true);
    expect(validContract(contract({ status: "bogus" as Contract["status"] }))).toBe(false);
    expect(validContract(contract({ obligations: "x" as unknown as ContractObligation[] }))).toBe(false);
    expect(validContract({ ...contract(), currency: "czk" })).toBe(false);
    expect(validContract({ ...contract(), valueMinor: -5 })).toBe(false);
    expect(validContract({ ...contract(), obligations: [obligation({ dueOn: "2026-13-01" })] })).toBe(false);
  });
});

describe("contractValue", () => {
  it("passes monthly through and normalizes a total over the term", () => {
    expect(contractValue(contract({ valueMinor: 12_000_000, valueKind: "monthly" }))).toBe(12_000_000);
    expect(contractValue(contract({ valueMinor: 3_000_000, valueKind: "total", startsOn: "2026-01-01", endsOn: "2026-04-01" }))).toBe(1_000_000);
    expect(contractValue(contract({ valueMinor: 3_000_000, valueKind: "total" }))).toBeUndefined();
    expect(contractValue(contract())).toBeUndefined();
  });
});

describe("activeContracts", () => {
  const data = { contracts: [contract({ id: "a" }), contract({ id: "b", status: "draft" }), contract({ id: "c", status: "signed", clientId: "person-2" }), contract({ id: "d", status: "ended" })] };
  it("keeps signed and active, optionally per client", () => {
    expect(activeContracts(data).map((c) => c.id)).toEqual(["a", "c"]);
    expect(activeContracts(data, "person-1").map((c) => c.id)).toEqual(["a"]);
  });
});

describe("contractDeadlines", () => {
  it("returns notice deadline for auto-renew and end date", () => {
    const c = contract({ endsOn: "2026-06-20", autoRenew: true, noticeDays: 14 });
    const deadlines = contractDeadlines(c, TODAY);
    expect(deadlines.map((d) => [d.date, d.kind])).toEqual([["2026-06-06", "notice"], ["2026-06-20", "end"]]);
  });
  it("skips notice for non-renewing and far dates", () => {
    expect(contractDeadlines(contract({ endsOn: "2026-06-20" }), TODAY).map((d) => d.kind)).toEqual(["end"]);
    expect(contractDeadlines(contract({ endsOn: "2027-01-01" }), TODAY)).toEqual([]);
    expect(contractDeadlines(contract({ status: "ended", endsOn: "2026-06-10" }), TODAY)).toEqual([]);
  });
});

describe("obligationsDue", () => {
  const base = { contracts: [] as Contract[], people: [] as Contact[] };
  it("surfaces once obligations inside the horizon and skips done or closed ones", () => {
    const rows = obligationsDue({ ...base, contracts: [
      contract({ id: "a", obligations: [obligation({ dueOn: "2026-06-10" })] }),
      contract({ id: "b", status: "ended", obligations: [obligation({ dueOn: "2026-06-10" })] }),
      contract({ id: "c", obligations: [obligation({ dueOn: "2026-06-10", doneOn: ["2026-06-05"] })] }),
      contract({ id: "d", obligations: [obligation({ dueOn: "2026-08-10" })] }),
    ] }, TODAY);
    expect(rows.map((r) => r.contract.id)).toEqual(["a"]);
    expect(rows[0].dueOn).toBe("2026-06-10");
  });
  it("recurring obligations default to the period start and stay open when stale", () => {
    const rows = obligationsDue({ ...base, contracts: [contract({ obligations: [obligation({ every: "monthly" })] })] }, TODAY);
    expect(rows[0].dueOn).toBe("2026-06-01");
    const done = obligationsDue({ ...base, contracts: [contract({ obligations: [obligation({ every: "monthly", doneOn: ["2026-06-01"] })] })] }, TODAY);
    expect(done).toEqual([]);
  });
});

describe("uncontractedJobs", () => {
  const job = (id: string, extra: Partial<Job> = {}): Job => ({ id, title: id, client: "Acme", currency: "CZK", status: "active", baselinePriceMinor: 5_000_000, baselineMinutes: 0, baselineScope: "", baselineDirectCostMinor: 0, directCostMinor: 0, work: [], changes: [], createdAt: now, updatedAt: now, ...extra });
  it("flags active jobs no live contract covers", () => {
    const data = { contracts: [contract({ jobIds: ["j1"] })], jobs: [job("j1"), job("j2"), job("j3", { status: "completed" })] };
    expect(uncontractedJobs(data)).toEqual(["j2"]);
  });
});

describe("contractCashEvents", () => {
  it("emits monthly income from today to the term end", () => {
    const c = contract({ id: "m", valueMinor: 10_000_000, valueKind: "monthly", currency: "CZK", startsOn: "2026-05-15", endsOn: "2026-08-20" });
    expect(contractCashEvents([c], "CZK", TODAY, "2026-12-31")).toEqual([
      { date: "2026-06-01", amountMinor: 10_000_000, id: "m" },
      { date: "2026-07-01", amountMinor: 10_000_000, id: "m" },
      { date: "2026-08-01", amountMinor: 10_000_000, id: "m" },
    ]);
  });
  it("does not count a retainer period twice once its invoice is issued", () => {
    const c = contract({ id: "m", valueMinor: 10_000_000, valueKind: "monthly", currency: "CZK", startsOn: "2026-05-01", retainer: { every: "monthly", amountMinor: 10_000_000 } });
    const issued = [{ recurring: { contractId: "m", period: "2026-06-01" }, amount: 100_000, currency: "CZK" }, { recurring: { contractId: "other", period: "2026-07-01" }, amount: 100_000, currency: "CZK" }];
    expect(contractCashEvents([c], "CZK", TODAY, "2026-07-31", issued)).toEqual([{ date: "2026-07-01", amountMinor: 10_000_000, id: "m" }]);
    expect(contractCashEvents([c], "CZK", TODAY, "2026-06-30", [{ ...issued[0], amount: 40_000 }])).toEqual([{ date: "2026-06-01", amountMinor: 6_000_000, id: "m" }]);
    const later = { ...c, startsOn: "2026-06-15" };
    expect(contractCashEvents([later], "CZK", TODAY, "2026-07-31", [{ ...issued[0], recurring: { contractId: "m", period: "2026-07-01" } }])).toEqual([{ date: "2026-06-15", amountMinor: 10_000_000, id: "m" }]);
  });
  it("ignores total, draft and foreign-currency contracts", () => {
    const skip = [contract({ valueKind: "total", valueMinor: 1, currency: "CZK" }), contract({ status: "draft", valueKind: "monthly", valueMinor: 1, currency: "CZK" }), contract({ valueKind: "monthly", valueMinor: 1, currency: "EUR" })];
    expect(contractCashEvents(skip, "CZK", TODAY, "2026-12-31")).toEqual([]);
  });
});
