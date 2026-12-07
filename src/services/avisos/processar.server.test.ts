import { afterEach, describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { processarAvisos } from "./processar.server";

afterEach(() => vi.restoreAllMocks());

const AGORA = new Date("2026-11-03T15:00:00Z");
/** 08:30 em Brasília: dentro da janela em que a fase de ausência roda. */
const NA_JANELA_DE_AUSENCIA = new Date("2026-11-03T11:30:00Z");

describe("processarAvisos", () => {
  it("roda_geracao_envio_e_ausencia_e_devolve_os_tres_resultados", async () => {
    const f = fakeSupabase({
      charges: { data: [] },
      whatsapp_templates: { data: [] },
      notificacoes: { data: [] },
    });
    const r = await processarAvisos({
      supabase: f.cliente,
      whatsapp: null,
      email: null,
      agora: AGORA,
    });
    expect(r).toEqual({
      gerados: { criados: 0 },
      ausencia: { criados: 0 },
      quest: { gerados: 0, avisados: 0 },
      envio: { enviadas: 0, falhas: 0, adiadas: 0, expiradas: 0, canceladas: 0 },
    });
  });

  it("conciliacao_roda_so_no_primeiro_quarto_de_hora_e_falha_dela_e_reportada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const asaas = { buscarPagamento: vi.fn(async () => ({ status: "PENDING" })) };
    const ativar = vi.fn(async () => {});
    const montar = () => fakeSupabase({ charges: { data: [{ id: "c1", student_id: "s1", status: "pendente", asaas_payment_id: "pay_1", due_date: "2026-11-03" }] }, whatsapp_templates: { data: [] }, notificacoes: { data: [] } });
    // 12:05 em Brasília: roda
    const r = await processarAvisos({ supabase: montar().cliente, whatsapp: null, email: null, agora: new Date("2026-11-03T15:05:00Z"), conciliacao: { asaas, ativar } });
    expect(r.conciliacao).toEqual({ verificadas: 1, baixadas: 0, vencidas: 0, falhas: [] });
    // 12:20: não roda
    asaas.buscarPagamento.mockClear();
    const r2 = await processarAvisos({ supabase: montar().cliente, whatsapp: null, email: null, agora: new Date("2026-11-03T15:20:00Z"), conciliacao: { asaas, ativar } });
    expect(r2.conciliacao).toBeUndefined();
    expect(asaas.buscarPagamento).not.toHaveBeenCalled();
    // erro de consulta ao banco na conciliação: reportado, mas o resto do ciclo roda
    const quebrado = fakeSupabase({ charges: { error: { message: "boom" } }, whatsapp_templates: { data: [] }, notificacoes: { data: [] } });
    await expect(
      processarAvisos({ supabase: quebrado.cliente, whatsapp: null, email: null, agora: new Date("2026-11-03T15:05:00Z"), conciliacao: { asaas, ativar } }),
    ).rejects.toThrow(/conciliação/);
  });

  it("fora_da_janela_das_8h_a_fase_de_ausencia_nem_consulta_o_banco", async () => {
    const f = fakeSupabase({
      charges: { data: [] },
      whatsapp_templates: { data: [] },
      notificacoes: { data: [] },
    });
    await processarAvisos({ supabase: f.cliente, whatsapp: null, email: null, agora: AGORA });
    expect(f.chamadas.some((c) => c.tabela === "enrollments")).toBe(false);
  });

  it("na_janela_das_8h_a_fase_de_ausencia_consulta_as_matriculas", async () => {
    const f = fakeSupabase({
      charges: { data: [] },
      whatsapp_templates: { data: [] },
      notificacoes: { data: [] },
      enrollments: { data: [] },
    });
    const r = await processarAvisos({
      supabase: f.cliente,
      whatsapp: null,
      email: null,
      agora: NA_JANELA_DE_AUSENCIA,
    });
    expect(r.ausencia).toEqual({ criados: 0 });
    expect(f.chamadas.some((c) => c.tabela === "enrollments")).toBe(true);
  });

  it("falha_na_ausencia_nao_impede_geracao_nem_envio_mas_e_reportada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeSupabase({
      charges: { data: [] },
      whatsapp_templates: { data: [] },
      notificacoes: { data: [] },
      enrollments: { error: { message: "banco fora" } },
    });
    await expect(
      processarAvisos({
        supabase: f.cliente,
        whatsapp: null,
        email: null,
        agora: NA_JANELA_DE_AUSENCIA,
      }),
    ).rejects.toThrow(/aus[êe]ncia/i);
    // geração e envio rodaram mesmo assim
    expect(f.chamadas.some((c) => c.tabela === "charges")).toBe(true);
    expect(gravou(f.chamadas, "notificacoes", "update").length).toBeGreaterThan(0);
  });

  it("falhas_em_geracao_e_ausencia_listam_as_duas_fases_separadas_por_virgula", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeSupabase({
      charges: { error: { message: "a" } },
      notificacoes: { data: [] },
      enrollments: { error: { message: "c" } },
    });
    await expect(
      processarAvisos({
        supabase: f.cliente,
        whatsapp: null,
        email: null,
        agora: NA_JANELA_DE_AUSENCIA,
      }),
    ).rejects.toThrow("ciclo de avisos com falha na(s) fase(s): geração, ausência");
  });

  it("falha_na_geracao_nao_impede_o_envio_dos_pendentes_mas_e_reportada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeSupabase({
      charges: { error: { message: "relacao inexistente" } },
      notificacoes: { data: [] },
    });
    await expect(
      processarAvisos({ supabase: f.cliente, whatsapp: null, email: null, agora: AGORA }),
    ).rejects.toThrow(/gera/i);
    // o envio rodou mesmo assim: a primeira etapa dele é um `update` em notificacoes
    expect(gravou(f.chamadas, "notificacoes", "update").length).toBeGreaterThan(0);
  });

  it("falha_no_envio_nao_desfaz_a_geracao_e_e_reportada", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeSupabase({
      charges: {
        data: [
          {
            id: "c1",
            due_date: "2026-11-04",
            status: "pendente",
            invoice_url: "https://asaas.test/i/1",
            enrollments: { status: "ativa", plan: { name: "Mensal" } },
            students: {
              id: "s1",
              full_name: "Ana Souza",
              phone: "11999998888",
              email: "ana@exemplo.com",
              is_minor: false,
              status: "ativo",
              guardian_students: [],
            },
          },
        ],
      },
      whatsapp_templates: {
        data: [{ key: "lembrete_vespera", body: "Olá {{nome}} {{link_regularizacao}}" }],
      },
      notificacoes: (metodos) =>
        metodos.includes("update")
          ? { error: { message: "banco fora" } }
          : { data: [{ id: "n1" }] },
    });
    await expect(
      processarAvisos({ supabase: f.cliente, whatsapp: null, email: null, agora: AGORA }),
    ).rejects.toThrow(/envio/i);
    expect(gravou(f.chamadas, "notificacoes", "upsert")).toHaveLength(1);
  });

  it("as_duas_fases_falhando_reporta_as_duas", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const f = fakeSupabase({
      charges: { error: { message: "a" } },
      notificacoes: { error: { message: "b" } },
    });
    await expect(
      processarAvisos({ supabase: f.cliente, whatsapp: null, email: null, agora: AGORA }),
    ).rejects.toThrow(/gera.*envio|envio.*gera/is);
  });
});
