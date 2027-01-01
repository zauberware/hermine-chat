import { sentryVitePlugin } from "@sentry/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig(({ command }) => ({
  plugins: [
    react(),
    tailwindcss(),
    // Leaves the id in the file by which Sentry finds the source map.
    // Without inject: false it also sets a release on the customer's window.
    sentryVitePlugin({ release: { inject: false }, telemetry: false }),
  ],
  // Vite leaves this one in when it builds a library.
  define: command === "build" ? { "process.env.NODE_ENV": '"production"' } : {},
  build: {
    sourcemap: true,
    lib: { entry: "src/index.tsx", formats: ["es"], fileName: "esm/index" },
    // One file, because customers' pages allow exactly one address.
    // minify: Vite leaves the whitespace in for ES libraries, about a quarter more.
    rolldownOptions: { output: { codeSplitting: false, minify: true } },
  },
  test: {
    environment: "jsdom",
    setupFiles: "src/testSetup.ts",
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));
