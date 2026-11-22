import { describe, expect, it } from "vitest";
import { portalConfig } from "./config";

describe("agency portal configuration", () => {
  const key = "sb_publishable_test";
  it("allows a distinct project and a local development instance", () => {
    expect(portalConfig("https://portal.example/", key, "https://workspace.example")).toEqual({ url: "https://portal.example", key });
    expect(portalConfig("http://127.0.0.1:54321", key, undefined)).toEqual({ url: "http://127.0.0.1:54321", key });
  });
  it.each([
    ["https://workspace.example/", key, "https://workspace.example"],
    ["http://portal.example", key, undefined],
    ["https://portal.example", "sb_secret_never_expose", undefined],
    ["https://portal.example", "legacy-key", undefined],
    ["https://operator:password@portal.example", key, undefined],
    ["https://portal.example/relay", key, undefined],
    ["https://portal.example/?token=unexpected", key, undefined],
    [undefined, key, undefined],
  ])("rejects unsafe or incomplete configuration", (url, key, workspace) => {
    expect(portalConfig(url, key, workspace)).toBeNull();
  });
});
