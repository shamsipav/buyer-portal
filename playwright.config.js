import { defineConfig } from '@playwright/test'
const baseURL = process.env.DEMO_URL || 'http://127.0.0.1:4187'
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/*.spec.js',
  use: { baseURL },
  webServer: process.env.DEMO_URL
    ? undefined
    : {
        command: 'npm run preview -- --host 127.0.0.1 --port 4187 --strictPort',
        url: baseURL,
      },
})
