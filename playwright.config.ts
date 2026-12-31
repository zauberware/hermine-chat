import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "tests",
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  // Headless WebKit draws no animation frames when the processor is busy.
  workers: 3,
  reporter: "list",
  projects: [
    { name: "chromium", use: devices["Desktop Chrome"] },
    { name: "firefox", use: devices["Desktop Firefox"] },
    { name: "webkit", use: devices["Desktop Safari"] },
  ],
});
