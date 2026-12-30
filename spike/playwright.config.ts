import { defineConfig, devices } from "@playwright/test";

const port = Number(process.env.PORT ?? 4173);

export default defineConfig({
  testDir: "tests",
  // Not *.spec.ts, so that v1's jest at the repo root does not pick these up.
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  workers: 6,
  timeout: 20_000,
  reporter: "list",
  use: { baseURL: `http://localhost:${port}` },
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
  webServer: { command: "npx vite preview", port },
});
