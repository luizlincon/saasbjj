import { describe, expect, it, vi } from "vitest";
import { handleFacialMatch, resultadoDoLog, type FacialMatchDeps } from "./facial-match.handler";

const AGORA = new Date("2026-11-04T15:00:00Z");
const UUID_A = "3f2a4b6c-1d2e-4f3a-8b4c-5d6e7f8a9b0c";
const UUID_EVT = "9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";

function req(corpo: unknown, segredo: string | null = "segredo-ok"): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (segredo !== null) headers["x-facial-secret"] = segredo;
  return new Request("https://portal.test/api/public/facial-match", {
    method: "POST",
    headers,
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
}

const valido = {
  idEvento: UUID_EVT,
  studentId: UUID_A,
  similarity: 0.71,
  terminalId: "terminal-01",
  occurredAt: "2026-11-04T14:59:50Z",
};

function deps(sobrescreve: Partial<FacialMatchDeps> = {}): FacialMatchDeps {
  return {
    segredo: "segredo-ok",
    registrar: vi.fn(async () => ({
      status: "PRESENCA_REGISTRADA" as const,
      primeiroNome: "Luis",
      turma: "Adulto",
      turmaId: "c1" as string | null,
    })),
    logar: vi.fn(async () => {}),
    agora: () => AGORA,
    ...sobrescreve,
  };
}

describe("handleFacialMatch", () => {
  it("sem_segredo_configurado_401", async () => {
    const r = await handleFacialMatch(req(valido), deps({ segredo: undefined }));
    expect(r.status).toBe(401);
  });

  it("segredo_errado_401", async () => {
    const d = deps();
    const r = await handleFacialMatch(req(valido, "errado"), d);
    expect(r.status).toBe(401);
    expect(d.registrar).not.toHaveBeenCalled();
  });

  it("sem_header_de_segredo_401", async () => {
    expect((await handleFacialMatch(req(valido, null), deps())).status).toBe(401);
  });

  it.each([
    ["uuid ruim", { ...valido, studentId: "123" }],
    ["similarity texto", { ...valido, similarity: "alta" }],
    ["terminal vazio", { ...valido, terminalId: "" }],
    ["faltando occurredAt", { ...valido, occurredAt: undefined }],
    ["data invalida", { ...valido, occurredAt: "ontem" }],
  ])("corpo_invalido_400: %s", async (_n, corpo) => {
    const d = deps();
    const r = await handleFacialMatch(req(corpo), d);
    expect(r.status).toBe(400);
    expect(d.registrar).not.toHaveBeenCalled();
  });

  it("json_quebrado_400", async () => {
    expect((await handleFacialMatch(req("{nao e json"), deps())).status).toBe(400);
  });

  it("occurredAt_antigo_400", async () => {
    const r = await handleFacialMatch(req({ ...valido, occurredAt: "2026-11-03T14:00:00Z" }), deps());
    expect(r.status).toBe(400);
  });

  it("occurredAt_no_futuro_400", async () => {
    const r = await handleFacialMatch(req({ ...valido, occurredAt: "2026-11-04T16:00:00Z" }), deps());
    expect(r.status).toBe(400);
  });

  it("repassa_ocorrencia_como_now_e_devolve_status_nome_turma", async () => {
    const d = deps();
    const r = await handleFacialMatch(req(valido), d);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ status: "PRESENCA_REGISTRADA", primeiroNome: "Luis", turma: "Adulto" });
    expect(d.registrar).toHaveBeenCalledWith({
      studentId: UUID_A,
      similarity: 0.71,
      terminalId: "terminal-01",
      now: new Date("2026-11-04T14:59:50Z"),
    });
  });

  it("loga_o_resultado", async () => {
    const d = deps();
    await handleFacialMatch(req(valido), d);
    expect(d.logar).toHaveBeenCalledWith({
      studentId: UUID_A,
      similarity: 0.71,
      terminalId: "terminal-01",
      status: "PRESENCA_REGISTRADA",
      inferenciaMs: null,
      rostos: null,
    });
  });

  it("guarda_o_tempo_e_os_rostos_quando_o_servico_envia", async () => {
    const d = deps();
    await handleFacialMatch(req({ ...valido, inferenciaMs: 312, rostos: 2 }), d);
    expect(d.logar).toHaveBeenCalledWith(expect.objectContaining({ inferenciaMs: 312, rostos: 2 }));
  });

  it("medida_invalida_e_recusada", async () => {
    expect((await handleFacialMatch(req({ ...valido, inferenciaMs: -5 }), deps())).status).toBe(400);
  });

  it("resultado_do_log_so_diz_match_quando_a_presenca_foi_aceita", () => {
    for (const s of ["PRESENCA_REGISTRADA", "PRESENCA_COM_PENDENCIA", "ALREADY_PRESENT"]) expect(resultadoDoLog(s)).toBe("match");
    expect(resultadoDoLog("PERFIL_INVALIDO")).toBe("perfil_invalido");
    expect(resultadoDoLog("ACESSO_BLOQUEADO")).toBe("acesso_bloqueado");
  });

  it("falha_ao_logar_nao_derruba_a_resposta", async () => {
    const d = deps({ logar: vi.fn(async () => { throw new Error("db fora"); }) });
    expect((await handleFacialMatch(req(valido), d)).status).toBe(200);
  });

  it("excecao_interna_vira_500_sem_vazar_detalhe", async () => {
    const d = deps({ registrar: vi.fn(async () => { throw new Error("senha do banco: 123"); }) });
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await handleFacialMatch(req(valido), d);
    spy.mockRestore();
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("senha");
  });

  describe("aviso aos professores (aluno em atraso)", () => {
    const comPendencia = () =>
      vi.fn(async () => ({
        status: "PRESENCA_COM_PENDENCIA" as const,
        primeiroNome: "Luis",
        turma: "Adulto",
        turmaId: "c1" as string | null,
      }));

    it("chama_o_aviso_uma_vez_com_aluno_turma_e_terminal_e_nao_vaza_turmaId", async () => {
      const aoPresencaComPendencia = vi.fn(async () => {});
      const d = deps({ registrar: comPendencia(), aoPresencaComPendencia });
      const r = await handleFacialMatch(req(valido), d);
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({
        status: "PRESENCA_COM_PENDENCIA",
        primeiroNome: "Luis",
        turma: "Adulto",
      });
      expect(aoPresencaComPendencia).toHaveBeenCalledTimes(1);
      expect(aoPresencaComPendencia).toHaveBeenCalledWith({
        studentId: UUID_A,
        turmaId: "c1",
        terminalId: "terminal-01",
      });
    });

    it.each(["PRESENCA_REGISTRADA", "ALREADY_PRESENT", "ACESSO_BLOQUEADO"] as const)(
      "status_%s_nao_chama_o_aviso",
      async (status) => {
        const aoPresencaComPendencia = vi.fn(async () => {});
        const registrar = vi.fn(async () => ({
          status,
          primeiroNome: "Luis",
          turma: "Adulto",
          turmaId: "c1" as string | null,
        }));
        await handleFacialMatch(req(valido), deps({ registrar, aoPresencaComPendencia }));
        expect(aoPresencaComPendencia).not.toHaveBeenCalled();
      },
    );

    it("falha_no_aviso_nao_derruba_a_resposta_e_e_logada", async () => {
      const spy = vi.spyOn(console, "error").mockImplementation(() => {});
      const aoPresencaComPendencia = vi.fn(async () => {
        throw new Error("banco fora");
      });
      const r = await handleFacialMatch(
        req(valido),
        deps({ registrar: comPendencia(), aoPresencaComPendencia }),
      );
      expect(r.status).toBe(200);
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
    });
  });
});

import { criarCacheIdempotencia } from "./facial-match.handler";

describe("idempotência por idEvento", () => {
  it("reenvio_do_mesmo_idEvento_devolve_a_resposta_original_sem_repetir_registro_log_nem_aviso", async () => {
    const aoPresencaComPendencia = vi.fn(async () => {});
    const d = deps({
      idempotencia: criarCacheIdempotencia(),
      aoPresencaComPendencia,
      registrar: vi.fn(async () => ({
        status: "PRESENCA_COM_PENDENCIA" as const,
        primeiroNome: "Luis",
        turma: "Adulto",
        turmaId: "c1" as string | null,
      })),
    });
    const a = await handleFacialMatch(req(valido), d);
    const b = await handleFacialMatch(req(valido), d);
    expect(await b.json()).toEqual(await a.json());
    expect(d.registrar).toHaveBeenCalledTimes(1);
    expect(d.logar).toHaveBeenCalledTimes(1);
    expect(aoPresencaComPendencia).toHaveBeenCalledTimes(1);
  });

  it("envios_simultaneos_do_mesmo_idEvento_processam_uma_vez", async () => {
    const d = deps({ idempotencia: criarCacheIdempotencia() });
    await Promise.all([handleFacialMatch(req(valido), d), handleFacialMatch(req(valido), d)]);
    expect(d.registrar).toHaveBeenCalledTimes(1);
  });

  it("idEvento_diferente_processa_de_novo", async () => {
    const d = deps({ idempotencia: criarCacheIdempotencia() });
    await handleFacialMatch(req(valido), d);
    await handleFacialMatch(req({ ...valido, idEvento: "1c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d" }), d);
    expect(d.registrar).toHaveBeenCalledTimes(2);
  });

  it("erro_500_nao_fica_guardado_e_o_reenvio_tenta_de_novo", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const registrar = vi
      .fn()
      .mockRejectedValueOnce(new Error("banco fora"))
      .mockResolvedValueOnce({ status: "PRESENCA_REGISTRADA", primeiroNome: "Luis", turma: "Adulto", turmaId: "c1" });
    const d = deps({ idempotencia: criarCacheIdempotencia(), registrar });
    expect((await handleFacialMatch(req(valido), d)).status).toBe(500);
    expect((await handleFacialMatch(req(valido), d)).status).toBe(200);
    spy.mockRestore();
    expect(registrar).toHaveBeenCalledTimes(2);
  });
});
