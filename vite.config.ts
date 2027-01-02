import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";

/** The day and the short name of the commit, such as "2027-01-02 a42c944". */
function version() {
  try {
    const args = ["log", "-1", "--format=%cs %h", "--abbrev=7"];
    return execFileSync("git", args, { encoding: "utf8", stdio: "pipe" }).trim() || "unknown";
  } catch {
    return "unknown";
  }
}

export default defineConfig({
  // Relative paths, so the exported folder also runs inside an itch.io ZIP. Only the online game
  // names another place: there the files come from the network that is close to every player.
  base: process.env.GAME_FILES ?? "./",
  define: { "import.meta.env.VITE_GAME_VERSION": JSON.stringify(version()) },
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 900,
    // Opened from a folder, a browser may refuse to load a font from a file beside the page.
    assetsInlineLimit: (file) => (file.endsWith(".woff2") ? true : undefined),
    rollupOptions: { input: ["index.html", "town.html", "hunter.html"] },
  },
});
