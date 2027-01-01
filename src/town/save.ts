/**
 * Small texts that outlive a page. Some browsers block storage for games inside another site, as on
 * itch.io. The tab's own name then carries them from page to page, until the tab is closed.
 */
const PREFIX = "hunt-save:";

function carried(): Record<string, string> {
  try {
    return window.name.startsWith(PREFIX) ? JSON.parse(window.name.slice(PREFIX.length)) : {};
  } catch {
    return {};
  }
}

export function load(key: string): string | null {
  try {
    const kept = localStorage.getItem(key);
    if (kept !== null) return kept;
  } catch {}
  return carried()[key] ?? null;
}

export function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    window.name = PREFIX + JSON.stringify({ ...carried(), [key]: value });
  }
}
