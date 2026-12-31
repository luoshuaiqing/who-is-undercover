import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:4191';
export default defineConfig({
  testDir: './tests',
  use: { baseURL, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  projects: [
    // The headless shell exposes SpeechRecognition.available but lacks its browser service.
    { name: 'chromium', use: { browserName: 'chromium', channel: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: { command: 'node server.js', url: baseURL, env: { PORT: '4191' } },
  expect: { timeout: 3000 },
  timeout: 45000,
});
