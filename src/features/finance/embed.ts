/** Accepts an https URL (or localhost for development) for the optional OpenTerminal embed. */
export function normalizeUrl(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    // Browsers percent-encode a host such as "not a url" instead of rejecting it, so the host is checked by hand.
    const local = url.hostname === "localhost";
    if (/\s/.test(value) || !/^[a-z0-9.-]+$/i.test(url.hostname) || (!local && !url.hostname.includes("."))) return null;
    return url.protocol === "https:" || local ? url.toString() : null;
  } catch {
    return null;
  }
}
