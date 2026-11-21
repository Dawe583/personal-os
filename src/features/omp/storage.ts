const LINK_KEY = "pos-omp-link";
const NAME_KEY = "pos-omp-name";

export interface OmpPrefs { link: string; name: string; remember: boolean }

export function readOmpPrefs(): OmpPrefs {
  try {
    const link = localStorage.getItem(LINK_KEY) ?? "";
    return { link, name: localStorage.getItem(NAME_KEY) ?? "", remember: Boolean(link) };
  } catch {
    return { link: "", name: "", remember: false };
  }
}

/** The link is a room secret, so it is stored only when the user opts in. */
export function writeOmpPrefs({ link, name, remember }: OmpPrefs) {
  try {
    if (remember) localStorage.setItem(LINK_KEY, link.trim());
    else localStorage.removeItem(LINK_KEY);
    if (name.trim()) localStorage.setItem(NAME_KEY, name.trim());
    else localStorage.removeItem(NAME_KEY);
  } catch {
    // storage unavailable (private mode): connecting still works
  }
}
