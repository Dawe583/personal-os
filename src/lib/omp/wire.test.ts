import { describe, expect, it } from "vitest";
import { importRoomKey, openFrame, sealFrame } from "./wire";

const raw = Uint8Array.from({ length: 32 }, (_, i) => i * 3);

describe("collab frames", () => {
  it("round-trips a sealed frame with its peer id", async () => {
    const key = await importRoomKey(raw);
    const sealed = await sealFrame(key, { t: "prompt", text: "ahoj" }, 7);
    expect(new DataView(sealed.buffer).getUint32(0, false)).toBe(7);
    expect(await openFrame(key, sealed)).toEqual({ peerId: 7, frame: { t: "prompt", text: "ahoj" } });
  });

  it("uses a fresh IV for every frame", async () => {
    const key = await importRoomKey(raw);
    const a = await sealFrame(key, { t: "abort" });
    const b = await sealFrame(key, { t: "abort" });
    expect(a.slice(4, 16)).not.toEqual(b.slice(4, 16));
  });

  it("refuses frames sealed with another key or truncated", async () => {
    const key = await importRoomKey(raw);
    const other = await importRoomKey(raw.map((b) => b ^ 1));
    const sealed = await sealFrame(other, { t: "abort" });
    await expect(openFrame(key, sealed)).rejects.toThrow();
    await expect(openFrame(key, sealed.slice(0, 10))).rejects.toThrow("too short");
  });
});
