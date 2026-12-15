import { expect, test } from "@playwright/test";

// Smoke tests das páginas públicas: pegam tela em branco, erro de JavaScript e rota quebrada depois de uma mudança.

const ignorar = [/favicon/i, /manifest/i, /Failed to load resource.*(40[0-9]|50[0-9])/i];

function coletarErros(page: import("@playwright/test").Page) {
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !ignorar.some((r) => r.test(m.text()))) erros.push(`console: ${m.text()}`);
  });
  return erros;
}

test.describe("Cronômetro de Jiu-Jitsu (/cronometro)", () => {
  test("abre sem erro e mostra o botão de iniciar", async ({ page }) => {
    const erros = coletarErros(page);
    const resposta = await page.goto("/cronometro");
    expect(resposta?.status()).toBe(200);
    await expect(page.getByRole("button", { name: /^Iniciar$/ })).toBeVisible();
    expect(erros).toEqual([]);
  });

  test("iniciar troca o botão para Pausar e pausar volta para Continuar", async ({ page }) => {
    await page.goto("/cronometro");
    // A página chega renderizada pelo servidor; só depois de hidratar o clique funciona.
    await page.waitForLoadState("networkidle");
    await page.getByRole("button", { name: /^Iniciar$/ }).click();
    await expect(page.getByRole("button", { name: /^Pausar$/ })).toBeVisible();
    await page.waitForTimeout(1200); // precisa correr algum tempo: pausado em 0 s o botão volta a dizer "Iniciar"
    await page.getByRole("button", { name: /^Pausar$/ }).click();
    await expect(page.getByRole("button", { name: /^Continuar$/ })).toBeVisible();
  });

  test("não tem rolagem horizontal", async ({ page }) => {
    await page.goto("/cronometro");
    const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(sobra).toBeLessThanOrEqual(1);
  });
});

test.describe("Rotas inexistentes", () => {
  test("endereço que não existe mostra a página de erro do app, sem quebrar", async ({ page }) => {
    const resposta = await page.goto("/rota-que-nao-existe-xyz");
    expect(resposta?.status()).toBe(404);
    await expect(page.locator("body")).not.toBeEmpty();
  });
});
