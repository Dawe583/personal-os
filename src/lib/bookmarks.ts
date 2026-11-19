export function normalizeBookmarkUrl(input: string): string | undefined {
  const value = input.trim();
  if (!value) return undefined;
  if (/\s/.test(value)) throw new Error("Invalid URL");
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(value) && !/^[^/?#]+:\d+(?:[/?#]|$)/.test(value);
  const url = new URL(hasScheme ? value : `https://${value}`);
  if (!/^https?:$/.test(url.protocol) || (!url.hostname.includes(".") && url.hostname !== "localhost" && !url.hostname.startsWith("["))) {
    throw new Error("Invalid URL");
  }
  return url.href;
}
