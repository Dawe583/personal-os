import type { AiProvider } from "./providers";

export function webgpuSupported(): boolean {
  return typeof navigator !== "undefined" && "gpu" in navigator;
}

/**
 * In-browser model, loaded only after the user downloads it from Settings.
 * Experimental until measured on a real device (iPhone Safari is the main
 * risk): it reports `unsupported` instead of failing at use.
 */
export const webgpuProvider: AiProvider = {
  id: "webgpu",
  available: async (settings) => {
    if (!settings.webgpuEnabled || !webgpuSupported()) return { ok: false, reason: "unsupported" };
    // No runtime is bundled yet; the experimental switch reserves the slot.
    return { ok: false, reason: "unsupported" };
  },
  complete: async () => { throw new Error("unsupported"); },
};
