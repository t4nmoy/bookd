import { defineConfig } from '@playwright/test';

// No browser projects and no web server: the fixtures start Chromium with the built extension and a fake X.
export default defineConfig({
  testDir: 'e2e',
  outputDir: '.cache/playwright-results',
  workers: 1,
  timeout: 60_000,
  reporter: 'list',
});
