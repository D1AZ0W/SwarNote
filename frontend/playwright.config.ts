import { defineConfig, devices } from '@playwright/test'

const isCI = Boolean(process.env.CI)

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command:
        'rm -f /tmp/swarnote-e2e.sqlite3 && uv run python manage.py migrate && uv run python manage.py seed_demo && uv run python manage.py runserver 8001',
      cwd: '../backend',
      url: 'http://127.0.0.1:8001/api/health/',
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        ...process.env,
        SWARNOTE_AI_PROVIDER: 'mock',
        DATABASE_URL: 'sqlite:////tmp/swarnote-e2e.sqlite3',
        CORS_ALLOWED_ORIGINS: 'http://localhost:5174',
      },
    },
    {
      command: 'pnpm dev --port 5174 --strictPort',
      url: 'http://localhost:5174',
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ...process.env,
        VITE_API_PROXY_TARGET: 'http://127.0.0.1:8001',
      },
    },
  ],
})
