import { describe, expect, it } from "vitest";
import { normalizeUrl } from "./embed";

describe("normalizeUrl", () => {
  it("accepts https addresses, with or without the scheme, and localhost", () => {
    expect(normalizeUrl("https://openterminal.vercel.app")).toBe("https://openterminal.vercel.app/");
    expect(normalizeUrl(" openterminal.vercel.app/app ")).toBe("https://openterminal.vercel.app/app");
    expect(normalizeUrl("http://localhost:5173")).toBe("http://localhost:5173/");
  });

  it("rejects text that is not an address, hosts without a domain and plain http", () => {
    for (const bad of ["", "not a url", "https://[", "terminal", "http://example.com", "https://exa mple.com"]) expect(normalizeUrl(bad)).toBeNull();
  });
});
