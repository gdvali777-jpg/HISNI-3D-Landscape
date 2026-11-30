import { defineConfig } from '@playwright/test';

// PR gate. Four widths only: desktop, the 768 phone/tablet edge, and the two phone widths.
const chrome = process.env.PLAYWRIGHT_CHROME;
const viewports = {
  desktop: { width: 1440, height: 900 },
  tablet: { width: 768, height: 1024 },
  phone: { width: 390, height: 844 },
  narrow: { width: 360, height: 740 },
};

export default defineConfig({
  testDir: 'tests/smoke',
  timeout: 60_000,
  expect: { timeout: 12_000 },
  fullyParallel: true,
  workers: 2,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5199',
    ...(chrome ? { launchOptions: { executablePath: chrome, args: ['--disable-gpu'] } } : {}),
  },
  projects: Object.entries(viewports).map(([name, viewport]) => ({
    name,
    use: {
      viewport,
      hasTouch: viewport.width <= 768,
      isMobile: viewport.width <= 768,
    },
  })),
  webServer: {
    command: 'npx vite --port 5199 --strictPort',
    url: 'http://localhost:5199/',
    reuseExistingServer: !process.env.CI,
  },
});
