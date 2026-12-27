import { defineConfig } from '@playwright/test';

const PORT = process.env['E2E_PORT'] ?? '4300';
const CORE_PORT = process.env['E2E_CORE_PORT'] ?? '8088';
const APP_URL = `http://localhost:${PORT}`;
const isCi = !!process.env['CI'];

/** The built app and the real server, on a database of their own. What it needs and how to run it: .agents/rules/e2e.md. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'e2e-results',
  timeout: 60_000,
  // Before GitHub cancels the job after 15 minutes: then there would be no report, and E2E_MAY_FAIL may not count.
  globalTimeout: isCi ? 10 * 60_000 : 0,
  expect: { timeout: 15_000 },
  workers: 2,
  retries: isCi ? 1 : 0,
  forbidOnly: isCi,
  reporter: isCi ? [['github'], ['list'], ['html', { outputFolder: 'e2e-report', open: 'never' }]] : 'list',
  use: {
    baseURL: APP_URL,
    // Already on Windows and on GitHub's machines, so nothing has to be downloaded.
    channel: 'msedge',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: `${process.platform === 'win32' ? '.\\mvnw.cmd' : './mvnw'} -q -B spring-boot:run -Dmaven.test.skip=true`,
      cwd: process.env['CORE_DIR'] ?? '../core',
      // Answers 401 as soon as the server is there, which is good enough for Playwright.
      url: `http://127.0.0.1:${CORE_PORT}/api/auth/me`,
      timeout: 240_000,
      reuseExistingServer: !isCi,
      env: {
        SPRING_PROFILES_ACTIVE: 'dev',
        SERVER_PORT: CORE_PORT,
        POSTGRES_DB: process.env['E2E_DB'] ?? 'heartandfear_e2e',
        FRONTEND_BASE_URL: APP_URL,
        CORS_ALLOWED_ORIGINS: APP_URL,
        JWT_COOKIE_SECURE: 'false',
        PICTURES_FOLDER: 'target/e2e-pictures',
        // The server doesn't start without them. Nobody signs in with Google here.
        GOOGLE_CLIENT_ID: 'none',
        GOOGLE_CLIENT_SECRET: 'none',
        LOGGING_FILE_NAME: 'target/e2e.log',
      },
    },
    {
      command: `npm start -- --configuration production --port ${PORT} --proxy-config e2e/support/proxy.conf.mjs`,
      url: APP_URL,
      timeout: 300_000,
      reuseExistingServer: !isCi,
      env: { E2E_CORE_PORT: CORE_PORT },
    },
  ],
});
