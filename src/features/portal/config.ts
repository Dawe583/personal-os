export type PortalConfig = { url: string; key: string };

export function portalConfig(url: string | undefined, key: string | undefined, workspaceUrl: string | undefined): PortalConfig | null {
  if (!url || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return null;
  try {
    const endpoint = new URL(url);
    const local = endpoint.hostname === "127.0.0.1" || endpoint.hostname === "localhost" || endpoint.hostname === "[::1]";
    if (!(endpoint.protocol === "https:" || (local && endpoint.protocol === "http:"))
      || endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash) return null;
    if (workspaceUrl && endpoint.origin === new URL(workspaceUrl).origin) return null;
    return { url: endpoint.origin, key };
  } catch {
    return null;
  }
}
