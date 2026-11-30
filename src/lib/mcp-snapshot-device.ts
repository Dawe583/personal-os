"use client";

import { useScope } from "./assistant-scope";
import { dayKey } from "./dates";
import { buildMcpSnapshot } from "./mcp-snapshot";
import { snapshot, useStore } from "./store";

/** Downloads the privacy-filtered snapshot the local MCP server reads; same shape every export. */
export function downloadMcpSnapshot() {
  const now = new Date();
  const data = buildMcpSnapshot(snapshot(useStore.getState()), useScope.getState(), dayKey(now), now);
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  a.download = "personal-os-mcp-snapshot.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}
