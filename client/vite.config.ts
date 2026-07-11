import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Dev server proxies API/internal/health to the Express server on :8090.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@nga/shared": fileURLToPath(new URL("../shared/src/index.ts", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://localhost:8090",
      "/internal": "http://localhost:8090",
      "/healthz": "http://localhost:8090",
      "/lots": "http://localhost:8090",
      "/sitemap.xml": "http://localhost:8090",
      "/robots.txt": "http://localhost:8090",
    },
  },
  build: {
    outDir: "dist",
    sourcemap: false,
  },
});
