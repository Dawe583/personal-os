import { describe, expect, it } from "vitest";
import { addCheck, buckets, incidents, latency, MAX_CHECKS, nameFromUrl, normalizeUrl, overall, privateHost, repoFromInput, sameSite, siteState, toDeploy, uptime, validSite, type Site, type SiteCheck } from "./sites";

const at = (min: number) => new Date(Date.UTC(2026, 10, 24, 12, 0) + min * 60_000).toISOString();
const check = (min: number, ok = true, ms = 200, status = ok ? 200 : 503): SiteCheck => ({ at: at(min), ok, status, ms });
const site = (checks: SiteCheck[] = []): Site => ({ id: "s1", name: "Site", url: "https://example.com/", pinned: false, checks, createdAt: at(0), updatedAt: at(0) });

describe("normalizeUrl", () => {
  it("adds https and drops the hash", () => {
    expect(normalizeUrl("example.com")).toBe("https://example.com/");
    expect(normalizeUrl(" http://x.cz/a#top ")).toBe("http://x.cz/a");
  });
  it("rejects other schemes, credentials and private hosts", () => {
    expect(normalizeUrl("http://[2606:4700::1111]/")).toBe("http://[2606:4700::1111]/");
    for (const bad of ["", "ftp://x.cz", "https://u:p@x.cz", "localhost:3000", "http://127.0.0.1", "http://10.1.2.3", "http://169.254.169.254/latest", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "intranet", "http://app.internal"]) expect(normalizeUrl(bad), bad).toBeUndefined();
  });
});

describe("privateHost", () => {
  it("knows private, loopback and mapped ranges", () => {
    for (const h of ["192.168.1.1", "172.20.0.1", "100.64.0.1", "0.0.0.0", "::ffff:10.0.0.1", "::ffff:7f00:1", "::ffff:a9fe:a9fe", "fd00::1", "fe80::1"]) expect(privateHost(h), h).toBe(true);
    for (const h of ["8.8.8.8", "172.32.0.1", "example.com", "2606:4700::1111"]) expect(privateHost(h), h).toBe(false);
  });
});

describe("validSite", () => {
  it("accepts a site and rejects bad urls, repos and checks", () => {
    expect(validSite(site([check(0)]))).toBe(true);
    expect(validSite(site(Array.from({ length: MAX_CHECKS + 100 }, (_, i) => check(i))))).toBe(true);
    expect(validSite({ ...site(), repo: "Dawe583/personal-os" })).toBe(true);
    expect(validSite({ ...site(), url: "example.com" })).toBe(false);
    expect(validSite({ ...site(), repo: "nope" })).toBe(false);
    expect(validSite({ ...site(), checks: [{ at: "x", ok: true, status: 200, ms: 1 }] })).toBe(false);
  });
});

describe("history", () => {
  it("caps checks and reads state, uptime and latency", () => {
    let s = site();
    for (let i = 0; i < MAX_CHECKS + 3; i++) s = addCheck(s, check(i));
    expect(s.checks).toHaveLength(MAX_CHECKS);
    expect(siteState(site())).toBe("unknown");
    expect(siteState(site([check(0, true, 2000)]))).toBe("slow");
    expect(siteState(site([check(0), check(1, false)]))).toBe("down");
    const checks = [check(0, true, 100), check(5, false), check(10, true, 300), check(15, true, 500)];
    expect(uptime(checks)).toBe(0.75);
    expect(uptime(checks, new Date(at(10)))).toBe(1);
    expect(uptime([])).toBeUndefined();
    expect(latency(checks)).toEqual({ p50: 300, p95: 500 });
    expect(latency([check(0, true, 100), check(5, true, 900)])).toEqual({ p50: 500, p95: 900 });
  });

  it("groups checks into buckets, oldest first", () => {
    const now = new Date(at(120));
    const b = buckets([check(10), check(20, false), check(100, true, 400)], now, 2, 1);
    expect(b).toHaveLength(2);
    expect(b[0]).toMatchObject({ checks: 2, failures: 1, uptime: 0.5, avgMs: 200 });
    expect(b[1]).toMatchObject({ checks: 1, failures: 0, uptime: 1, avgMs: 400 });
    expect(buckets([], now, 3, 24).every((x) => x.uptime === undefined)).toBe(true);
  });

  it("finds incidents, newest first, with an open one last checked down", () => {
    const list = incidents([check(0), check(5, false, 0, 0), check(10, false), check(15), check(20, false)]);
    expect(list).toEqual([
      { start: at(20), failures: 1, status: 503 },
      { start: at(5), end: at(15), failures: 2, status: 0 },
    ]);
  });

  it("rolls sites up into one state", () => {
    expect(overall([])).toBe("unknown");
    expect(overall([site([check(0)]), site([check(0, true, 1600)])])).toBe("slow");
    expect(overall([site([check(0)]), site([check(0, false)])])).toBe("down");
  });
});

describe("deploys and names", () => {
  it("maps a GitHub deployment and its status", () => {
    expect(toDeploy({ id: 7, environment: "Production", ref: "main", sha: "abcdef123", created_at: at(0), creator: { login: "vercel[bot]" } }, { state: "success", environment_url: "https://x.vercel.app" }))
      .toEqual({ id: 7, environment: "Production", ref: "main", sha: "abcdef1", createdAt: at(0), state: "success", url: "https://x.vercel.app", creator: "vercel[bot]" });
    expect(toDeploy({ id: 8 }, { state: "weird", target_url: "javascript:alert(1)" })).toMatchObject({ state: "pending", environment: "production" });
    expect(toDeploy({ id: 8 }).url).toBeUndefined();
  });
  it("reads repos and names", () => {
    expect(repoFromInput("https://github.com/Dawe583/personal-os.git")).toBe("Dawe583/personal-os");
    expect(repoFromInput("Dawe583/personal-os/")).toBe("Dawe583/personal-os");
    expect(repoFromInput("personal-os")).toBeUndefined();
    expect(nameFromUrl("https://www.x.cz/a")).toBe("x.cz");
  });
});

describe("site edits", () => {
  it("treats a scheme switch as the same site", () => {
    expect(sameSite("http://example.com/", "https://example.com/")).toBe(true);
    expect(sameSite("https://example.com/", "https://example.org/")).toBe(false);
  });
  it("accepts nonstandard status codes such as 999", () => {
    const site = { id: "s1", name: "LinkedIn", url: "https://www.linkedin.com/", pinned: false, checks: [{ at: "2026-01-01T00:00:00.000Z", ok: false, status: 999, ms: 120 }], createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };
    expect(validSite(site)).toBe(true);
  });
});
