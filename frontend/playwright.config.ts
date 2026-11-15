import { defineConfig } from '@playwright/test'

const baseURL = process.env.E2E_FRONTEND_URL ?? 'http://127.0.0.1:5179'

export default defineConfig({
  testDir: './tests',
  workers: 1,
  timeout: 30000,
  reporter: 'list',
  use: {
    baseURL,
    channel: process.env.E2E_BROWSER_CHANNEL ?? 'chrome',
    headless: true,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run dev -- --host 127.0.0.1 --port ${new URL(baseURL).port} --strictPort`,
    url: baseURL,
    reuseExistingServer: false,
    env: {
      VITE_API_URL: process.env.E2E_BACKEND_URL ?? 'http://127.0.0.1:8786',
      VITE_SUPABASE_URL: 'https://test-project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'test-publishable-key',
    },
  },
})
