import { defineConfig } from "@playwright/test"

const baseURL = "http://127.0.0.1:3219"

export default defineConfig({
  testDir: "./tests",
  use: { baseURL, channel: process.env.PLAYWRIGHT_CHANNEL },
  webServer: {
    command: "pnpm exec next dev --hostname 127.0.0.1 --port 3219",
    url: baseURL,
    timeout: 120_000,
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
})
