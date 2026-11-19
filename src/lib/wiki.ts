export const normalizeTitle = (title: string) => title.trim().normalize("NFC").toLocaleLowerCase();

export function mapWikiLinks(body: string, replace: (title: string, original: string) => string): string {
  const markers = /^ {0,3}(`{3,})(?!`)[^`\n]*(?:\n|$)|^ {0,3}(~{3,})[^\n]*(?:\n|$)|`+/gm;
  const transform = (text: string) => text.replace(/\[\[([^\]\n]+)\]\]/g, (original, title: string) => replace(title.trim(), original));
  let result = "";
  let cursor = 0;
  let marker: RegExpExecArray | null;
  while ((marker = markers.exec(body))) {
    result += transform(body.slice(cursor, marker.index));
    let end = markers.lastIndex;
    const fence = marker[1] || marker[2];
    if (fence) {
      const closing = new RegExp(`^ {0,3}${fence[0]}{${fence.length},}[ \\t]*\\r?$`, "gm");
      closing.lastIndex = end;
      const match = closing.exec(body);
      end = match ? closing.lastIndex : body.length;
    } else {
      const runs = /`+/g;
      runs.lastIndex = end;
      let closing: RegExpExecArray | null;
      while ((closing = runs.exec(body))) {
        if (closing[0].length === marker[0].length) {
          end = runs.lastIndex;
          break;
        }
      }
    }
    result += body.slice(marker.index, end);
    cursor = end;
    markers.lastIndex = end;
  }
  return result + transform(body.slice(cursor));
}

export function withWikiLinks(body: string): string {
  return mapWikiLinks(body, (title) => `[${title}](#note:${encodeURIComponent(title)})`);
}
