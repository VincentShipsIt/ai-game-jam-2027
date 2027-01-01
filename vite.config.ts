import { defineConfig } from "vite";

// Relative paths, so the exported folder also runs inside an itch.io ZIP.
export default defineConfig({
  base: "./",
  build: {
    target: "es2023",
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: ["index.html", "town.html", "hunter.html"] },
  },
});
