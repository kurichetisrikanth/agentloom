import { defineConfig } from '@playwright/test';

/** Another port lets two copies of the project run their tests side by side. */
const port = process.env.E2E_PORT ?? '4173';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  timeout: 15_000,
  workers: 3,
  forbidOnly: !!process.env.CI,
  use: {
    baseURL: `http://localhost:${port}`,
    viewport: { width: 1440, height: 900 },
    channel: process.env.PW_CHANNEL,
    actionTimeout: 5000,
  },
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    // E2E_SHARED=1 uses a server that is already running, so parts of the suite can run side by side.
    reuseExistingServer: !!process.env.E2E_SHARED,
  },
});
