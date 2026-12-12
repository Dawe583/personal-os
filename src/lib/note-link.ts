/** Notes reads the ID from the fragment, never a server-visible query string. */
export function noteHref(id: string, edit = false) {
  return `/notes#note=${encodeURIComponent(id)}${edit ? "&edit=1" : ""}`;
}
