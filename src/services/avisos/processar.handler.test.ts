import { afterEach, describe, expect, it, vi } from "vitest";
import { handleProcessarAvisos } from "./processar.handler";

afterEach(() => vi.restoreAllMocks());

const SEGREDO = "segredo-longo-de-teste";

function pedido(cabecalhos: Record<string, string> = {}) {
  return new Request("http://127.0.0.1:3100/api/internal/avisos/processar", {
    method: "POST",
    headers: cabecalhos,
  });
}

describe("handleProcessarAvisos", () => {
  it("sem_cabecalho_de_segredo_e_401_e_nao_executa", async () => {
    const executar = vi.fn(async () => ({}));
    const r = await handleProcessarAvisos(pedido(), { segredo: SEGREDO, executar });
    expect(r.status).toBe(401);
    expect(executar).not.toHaveBeenCalled();
  });

  it("segredo_errado_e_401", async () => {
    const executar = vi.fn(async () => ({}));
    const r = await handleProcessarAvisos(pedido({ "x-avisos-secret": "errado" }), {
      segredo: SEGREDO,
      executar,
    });
    expect(r.status).toBe(401);
    expect(executar).not.toHaveBeenCalled();
  });

  it("servidor_sem_segredo_configurado_recusa_ate_cabecalho_vazio", async () => {
    const executar = vi.fn(async () => ({}));
    const r = await handleProcessarAvisos(pedido({ "x-avisos-secret": "" }), {
      segredo: undefined,
      executar,
    });
    expect(r.status).toBe(401);
    expect(executar).not.toHaveBeenCalled();
  });

  it.each(["x-forwarded-for", "forwarded"])("segredo_certo_mas_com_%s_e_403", async (cabecalho) => {
    const executar = vi.fn(async () => ({}));
    const r = await handleProcessarAvisos(
      pedido({ "x-avisos-secret": SEGREDO, [cabecalho]: "203.0.113.9" }),
      { segredo: SEGREDO, executar },
    );
    expect(r.status).toBe(403);
    expect(executar).not.toHaveBeenCalled();
  });

  it("segredo_certo_executa_uma_vez_e_devolve_o_resultado", async () => {
    const executar = vi.fn(async () => ({ criados: 2 }));
    const r = await handleProcessarAvisos(pedido({ "x-avisos-secret": SEGREDO }), {
      segredo: SEGREDO,
      executar,
    });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, resultado: { criados: 2 } });
    expect(executar).toHaveBeenCalledTimes(1);
  });

  it("erro_na_execucao_e_500_sem_vazar_a_mensagem", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const executar = vi.fn(async () => {
      throw new Error("chave SECRETA do banco");
    });
    const r = await handleProcessarAvisos(pedido({ "x-avisos-secret": SEGREDO }), {
      segredo: SEGREDO,
      executar,
    });
    expect(r.status).toBe(500);
    const corpo = await r.text();
    expect(corpo).toBe(JSON.stringify({ erro: "interno" }));
    expect(corpo).not.toContain("SECRETA");
  });
});
