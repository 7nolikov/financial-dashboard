import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const URL = `http://localhost:${PORT}/financial-dashboard/`;

/** Runs against the production build, because CSP and offline exist only there. */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? [['github'], ['list']] : 'list',
  timeout: 20_000,
  use: { baseURL: URL, trace: 'retain-on-failure' },
  webServer: {
    command: `pnpm exec vite preview --port ${PORT} --strictPort`,
    url: URL,
    reuseExistingServer: false,
  },
  projects: [
    {
      name: 'phone-chromium',
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 } },
    },
    {
      name: 'phone-webkit',
      use: { ...devices['iPhone 15'], viewport: { width: 375, height: 640 } },
    },
    {
      name: 'desktop-chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'desktop-firefox',
      use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } },
    },
  ],
});
