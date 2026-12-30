import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// The tests open the real editor: backend + frontend, on the ports that the
// CORS of the backend and api.ts need.
const venv = ["../backend/.venv/bin/python", "../backend/.venv/Scripts/python.exe"].find((p) =>
  existsSync(new URL(p, import.meta.url))
);
const python = venv ? venv.replace("../backend/", "") : "python";

export default defineConfig({
  testDir: "./e2e",
  timeout: 20_000,
  forbidOnly: !!process.env.CI,
  // No automatic retry: a test that passes only the second time hides a defect.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:5173",
    // In this window the ES-DE screen fits at 50%: one mouse pixel is two of its pixels.
    viewport: { width: 1582, height: 1000 },
    // 1 screen pixel = 1 canvas pixel: the tests read colors of the canvas.
    deviceScaleFactor: 1,
    actionTimeout: 5_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  // Never reuses an open server: it can have old code.
  webServer: [
    {
      command: `"${python}" -m uvicorn app.main:app --port 8000`,
      cwd: "../backend",
      url: "http://localhost:8000/schema",
      reuseExistingServer: false,
    },
    {
      command: "npm run dev -- --port 5173 --strictPort",
      url: "http://localhost:5173",
      reuseExistingServer: false,
    },
  ],
});
