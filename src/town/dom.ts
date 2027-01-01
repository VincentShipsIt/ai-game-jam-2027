export function make(tag: string, className = "", text = "") {
  const e = document.createElement(tag);
  e.className = className;
  e.textContent = text;
  return e;
}

/** Changing text only when it differs keeps screen readers and text selection calm. */
export function write(e: HTMLElement, text: string) {
  if (e.textContent !== text) e.textContent = text;
}

/** A row of small marks, one for each level. */
export function pips(most: number) {
  const row = make("span", "level");
  row.setAttribute("role", "img");
  const marks = Array.from({ length: most }, () => row.appendChild(make("i")));
  return {
    row,
    show(level: number) {
      for (const [i, mark] of marks.entries()) mark.className = i < level ? "on" : "";
      row.setAttribute("aria-label", `Level ${level} of ${most}`);
    },
  };
}
