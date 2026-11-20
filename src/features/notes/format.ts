/** Markdown formatting for the note editor. Pure, so the toolbar and keyboard shortcuts behave the same and can be tested. */

export type FormatKind = "heading" | "bold" | "italic" | "checklist" | "code" | "link";

export interface Selection {
  text: string;
  start: number;
  end: number;
}

function wrap({ text, start, end }: Selection, before: string, after = before): Selection {
  const selected = text.slice(start, end);
  if (text.slice(start - before.length, start) === before && text.slice(end, end + after.length) === after) {
    return { text: text.slice(0, start - before.length) + selected + text.slice(end + after.length), start: start - before.length, end: end - before.length };
  }
  if (selected.startsWith(before) && selected.endsWith(after) && selected.length >= before.length + after.length) {
    const inner = selected.slice(before.length, selected.length - after.length);
    return { text: text.slice(0, start) + inner + text.slice(end), start, end: start + inner.length };
  }
  return { text: text.slice(0, start) + before + selected + after + text.slice(end), start: start + before.length, end: end + before.length };
}

/** Applies `edit` to every line the selection touches and keeps the selection over those lines. */
function editLines({ text, start, end }: Selection, edit: (lines: string[]) => string[]): Selection {
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const lineEnd = text.indexOf("\n", end > start && text[end - 1] === "\n" ? end - 1 : end);
  const to = lineEnd === -1 ? text.length : lineEnd;
  const block = edit(text.slice(from, to).split("\n")).join("\n");
  const next = text.slice(0, from) + block + text.slice(to);
  if (start === end) {
    const caret = Math.max(from, Math.min(from + block.length, start + (block.length - (to - from))));
    return { text: next, start: caret, end: caret };
  }
  return { text: next, start: from, end: from + block.length };
}

const HEADING = /^(#{1,3}) /;
const CHECK = /^(\s*)[-*] \[[ xX]\] /;

export function applyFormat(sel: Selection, kind: FormatKind): Selection {
  switch (kind) {
    case "bold":
      return wrap(sel, "**");
    case "italic":
      return wrap(sel, "_");
    case "link":
      return wrap(sel, "[[", "]]");
    case "code":
      return sel.text.slice(sel.start, sel.end).includes("\n") ? wrap(sel, "```\n", "\n```") : wrap(sel, "`");
    case "heading":
      // Cycles a line through # → ## → ### → plain text.
      return editLines(sel, (lines) =>
        lines.map((line) => {
          const level = line.match(HEADING)?.[1].length ?? 0;
          const rest = line.replace(HEADING, "");
          return level >= 3 ? rest : `${"#".repeat(level + 1)} ${rest}`;
        }),
      );
    case "checklist": {
      return editLines(sel, (lines) => {
        const filled = lines.filter((l) => l.trim());
        const all = filled.length > 0 && filled.every((l) => CHECK.test(l));
        return lines.map((line) => {
          if (all) return line.replace(CHECK, "$1");
          if (CHECK.test(line) || (!line.trim() && lines.length > 1)) return line;
          const indent = line.match(/^\s*/)![0];
          return `${indent}- [ ] ${line.slice(indent.length).replace(/^[-*] /, "")}`;
        });
      });
    }
  }
}
