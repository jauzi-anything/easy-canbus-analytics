/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// Same headers as public/_headers (production hosting): cross-origin isolation and a strict CSP.
const securityHeaders = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "require-corp",
};

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "prompt",
      injectRegister: false,
      manifest: {
        name: "CANBus Processor",
        short_name: "CANBus",
        description: "Process CAN bus data in your browser.",
        theme_color: "#1F56E0",
        background_color: "#FAFAFB",
        display: "standalone",
        icons: [{ src: "/favicon.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: {
        // App shell and every chunk (engine, report, export) so the app works offline after the first visit (FR-70).
        globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: "/index.html",
      },
    }),
  ],
  worker: { format: "es" },
  server: {
    port: 5173,
    headers: securityHeaders,
    watch: process.env.CHOKIDAR_USEPOLLING === "true" ? { usePolling: true } : undefined,
  },
  preview: { headers: securityHeaders },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
