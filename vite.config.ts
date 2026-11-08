import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import { defineConfig } from "vite";

export default defineConfig({
  root: "web",
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@shared": path.resolve(import.meta.dirname, "shared") } },
  // Served from localhost only; the 500 kB default targets network-loaded sites.
  build: { outDir: "../dist", emptyOutDir: true, chunkSizeWarningLimit: 1000 },
  server: { port: 4101, proxy: { "/api": "http://127.0.0.1:4100" } },
});
