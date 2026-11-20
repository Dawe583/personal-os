import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/assistant/route";

// The handler waits for `connection()`, which only exists inside a Next.js request.
vi.mock("next/server", () => ({ connection: async () => undefined }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("assistant configuration", () => {
  it.each([false, true])("caches configured=%s without sending workspace data", async (configured) => {
    const fetcher = vi.fn().mockResolvedValue(Response.json({ configured }));
    vi.stubGlobal("fetch", fetcher);
    const { isAssistantConfigured } = await import("./assistant-client");
    expect(await Promise.all([isAssistantConfigured(), isAssistantConfigured()])).toEqual([configured, configured]);
    expect(await isAssistantConfigured()).toBe(configured);
    expect(fetcher).toHaveBeenCalledExactlyOnceWith("/api/assistant", { cache: "no-store" });
  });

  it("falls back locally on network errors and allows a later retry", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(Response.json({ configured: true }));
    vi.stubGlobal("fetch", fetcher);
    const { isAssistantConfigured } = await import("./assistant-client");
    expect(await isAssistantConfigured()).toBe(false);
    expect(await isAssistantConfigured()).toBe(true);
  });

  it("does not treat an error or missing configured flag as configuration", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(Response.json({})));
    const { isAssistantConfigured } = await import("./assistant-client");
    expect(await isAssistantConfigured()).toBe(false);
    expect(await isAssistantConfigured()).toBe(false);
  });

  it("exposes only a boolean and requires both server settings", async () => {
    vi.stubEnv("AI_API_KEY", "test-key");
    vi.stubEnv("AI_MODEL", "");
    expect(await (await GET()).json()).toEqual({ configured: false });
    vi.stubEnv("AI_MODEL", "test-model");
    const response = await GET();
    expect(await response.json()).toEqual({ configured: true });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
