import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 15_000,
  workers: 3,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1440, height: 900 },
    channel: process.env.PW_CHANNEL,
    actionTimeout: 5000,
  },
  webServer: {
    command: 'npm run build && npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    // E2E_SHARED=1 uses a server that is already running, so parts of the suite can run side by side.
    reuseExistingServer: !!process.env.E2E_SHARED,
  },
});
