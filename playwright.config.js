import { defineConfig } from "@playwright/test";

const port = process.env.E2E_PORT || "18764";
const baseURL = "http://127.0.0.1:" + port;

export default defineConfig({
  testDir: "./e2e",
  // Preserve browser diagnostics when a long end-to-end flow fails in CI.
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    launchOptions: process.env.BROWSER_EXECUTABLE
      ? { executablePath: process.env.BROWSER_EXECUTABLE }
      : {},
  },
  webServer: {
    command: "node --import ./e2e/mock-mail.js server.js",
    url: baseURL + "/api/status",
    env: {
      PORT: port,
      APP_ORIGIN: baseURL,
      DB_PATH: "private/e2e-" + Date.now() + ".sqlite",
      REGISTRATION_KEY: "test-only-key-at-least-24-characters",
      ACCOUNT_PILOT_ENABLED: "true",
      RESEND_API_KEY: "test-mail-only",
      MAIL_FROM: "test@example.test",
      TEST_MAIL_FILE: "private/e2e-mail-" + port + ".jsonl",
      OPENAI_API_KEY: "",
      OPENAI_MODEL: "",
    },
  },
});
