import { describe, expect, it } from "vitest";
import { applyFormat, type Selection } from "./format";

/** `|` marks the caret, `«` `»` a selection. */
const sel = (marked: string): Selection => {
  const caret = marked.indexOf("|");
  if (caret >= 0) return { text: marked.replace("|", ""), start: caret, end: caret };
  const start = marked.indexOf("«");
  const end = marked.indexOf("»") - 1;
  return { text: marked.replace("«", "").replace("»", ""), start, end };
};
const show = ({ text, start, end }: Selection) => (start === end ? text.slice(0, start) + "|" + text.slice(start) : text.slice(0, start) + "«" + text.slice(start, end) + "»" + text.slice(end));
const run = (marked: string, kind: Parameters<typeof applyFormat>[1]) => show(applyFormat(sel(marked), kind));

describe("markdown formatting", () => {
  it("wraps and unwraps inline styles", () => {
    expect(run("say «hi» now", "bold")).toBe("say **«hi»** now");
    expect(run("say **«hi»** now", "bold")).toBe("say «hi» now");
    expect(run("say |", "italic")).toBe("say _|_");
    expect(run("see «Plan»", "link")).toBe("see [[«Plan»]]");
    expect(run("run «npm test»", "code")).toBe("run `«npm test»`");
    expect(run("«a\nb»", "code")).toBe("```\n«a\nb»\n```");
  });

  it("cycles headings on the current line", () => {
    expect(run("one\nTi|tle\nthree", "heading")).toBe("one\n# Ti|tle\nthree");
    expect(run("# Ti|tle", "heading")).toBe("## Ti|tle");
    expect(run("### Ti|tle", "heading")).toBe("Ti|tle");
  });

  it("toggles checklist items across selected lines", () => {
    expect(run("«milk\n- eggs»", "checklist")).toBe("«- [ ] milk\n- [ ] eggs»");
    expect(run("«- [ ] milk\n- [x] eggs»", "checklist")).toBe("«milk\neggs»");
    expect(run("|", "checklist")).toBe("- [ ] |");
  });
});
