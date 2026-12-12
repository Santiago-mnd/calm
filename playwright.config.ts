import { defineConfig } from '@playwright/test';
import { webglArgs } from './scripts/browser.ts';

const port = 4418;
const serverSeconds = Number(process.env.CALM_SERVER_SECONDS ?? 1800);

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  fullyParallel: false,
  reporter: 'list',
  timeout: 120_000,
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    launchOptions: { args: webglArgs },
  },
  webServer: {
    command: `timeout --foreground ${serverSeconds} node scripts/serve.ts ${port}`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: false,
  },
});
