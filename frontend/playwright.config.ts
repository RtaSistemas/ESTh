import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";

// Os testes abrem o editor de verdade: backend + frontend, nas portas que o
// CORS do backend e o api.ts exigem.
const venv = ["../backend/.venv/bin/python", "../backend/.venv/Scripts/python.exe"].find((p) =>
  existsSync(new URL(p, import.meta.url))
);
const python = venv ? venv.replace("../backend/", "") : "python";

export default defineConfig({
  testDir: "./e2e",
  timeout: 20_000,
  forbidOnly: !!process.env.CI,
  // Sem repetição automática: um teste que só passa na segunda vez esconde um defeito.
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://localhost:5173",
    // Nesta janela a tela do ES-DE cabe com 50%: um pixel do mouse são dois dela.
    viewport: { width: 1526, height: 1000 },
    // 1 pixel de tela = 1 pixel do canvas: os testes leem cores do canvas.
    deviceScaleFactor: 1,
    actionTimeout: 5_000,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  // Nunca reaproveita um servidor aberto: ele pode estar com código antigo.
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
