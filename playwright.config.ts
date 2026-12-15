// Testes de ponta a ponta (navegador de verdade). Rodam contra o app em modo dev; E2E_BASE_URL aponta para outro endereço.
// Smoke tests de páginas PÚBLICAS que não dependem de banco: servem para pegar tela quebrada, não regra de negócio (essa fica no Vitest).
import { defineConfig, devices } from "@playwright/test";

const porta = Number(process.env["E2E_PORT"] ?? 8080);
const urlBase = process.env["E2E_BASE_URL"] ?? `http://localhost:${porta}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env["CI"],
  retries: process.env["CI"] ? 1 : 0,
  reporter: process.env["CI"] ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL: urlBase, trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "celular", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env["E2E_BASE_URL"]
    ? undefined
    : {
        command: `bun run dev --port ${porta}`,
        url: urlBase,
        reuseExistingServer: !process.env["CI"],
        timeout: 120_000,
        // Sem .env (CI) o cliente do Supabase se recusa a subir. Valores de mentira bastam: estas páginas não falam com o banco.
        env: {
          SUPABASE_URL: process.env["SUPABASE_URL"] ?? "http://127.0.0.1:9",
          SUPABASE_PUBLISHABLE_KEY: process.env["SUPABASE_PUBLISHABLE_KEY"] ?? "e2e-sem-banco",
          // O navegador lê as variáveis com prefixo VITE_.
          VITE_SUPABASE_URL: process.env["VITE_SUPABASE_URL"] ?? "http://127.0.0.1:9",
          VITE_SUPABASE_PUBLISHABLE_KEY: process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "e2e-sem-banco",
        },
      },
});
