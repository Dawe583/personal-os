const COPIED = ["fontFamily", "fontSize", "fontWeight", "fontStyle", "letterSpacing", "lineHeight", "textTransform", "wordSpacing", "textIndent", "tabSize", "paddingTop", "paddingRight", "paddingBottom", "paddingLeft"] as const;

/** Position of the character at `index` inside a textarea, relative to the textarea's top-left corner and scrolled content. */
export function caretPosition(el: HTMLTextAreaElement, index: number): { top: number; left: number; lineHeight: number } {
  const style = getComputedStyle(el);
  const mirror = document.createElement("div");
  for (const prop of COPIED) mirror.style[prop] = style[prop];
  Object.assign(mirror.style, {
    position: "absolute",
    top: "0",
    left: "-9999px",
    visibility: "hidden",
    boxSizing: "content-box",
    width: `${el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)}px`,
    whiteSpace: "pre-wrap",
    overflowWrap: "break-word",
  });
  mirror.textContent = el.value.slice(0, index);
  const marker = document.createElement("span");
  marker.textContent = el.value.slice(index) || ".";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);
  const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
  const position = { top: marker.offsetTop - el.scrollTop, left: marker.offsetLeft - el.scrollLeft, lineHeight };
  mirror.remove();
  return position;
}
