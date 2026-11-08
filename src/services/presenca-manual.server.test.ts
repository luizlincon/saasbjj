import { describe, expect, it } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { registrarPresencaManual } from "./presenca-manual.server";

// Segunda-feira, 19:45 em Brasília (22:45 UTC)
const SEGUNDA_19H45 = new Date("2026-11-09T22:45:00Z");
// Sábado, 23:17 em Brasília (02:17 UTC de domingo): o dia de Brasília é sábado
const SABADO_23H17 = new Date("2026-11-08T02:17:00Z");

const EM_DIA = { active_enrollment_id: "m1", status_summary: "regular" };
const entrada = { studentId: "a", usuarioId: "u1" };

function cenario(over: Record<string, unknown> = {}) {
  return fakeSupabase({
    students: { data: { id: "a" } },
    classes: (m: string[]) =>
      m.includes("maybeSingle")
        ? { data: { id: "c1", name: "Kids" } }
        : { data: [{ id: "c1", name: "Kids", start_time: "20:00:00", end_time: "21:00:00" }] },
    class_enrollments: { data: [{ class_id: "c1" }] },
    attendance: (m: string[]) => (m.includes("insert") ? {} : { data: null }),
    ...over,
  } as never);
}

describe("registrarPresencaManual", () => {
  it("aluno_sem_cadastro_e_recusado", async () => {
    const f = cenario({ students: { data: null } });
    const r = await registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => EM_DIA, agora: SEGUNDA_19H45 });
    expect(r.status).toBe("ALUNO_NAO_ENCONTRADO");
    expect(gravou(f.chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("sem_matricula_ativa_e_recusado", async () => {
    for (const saude of [
      { active_enrollment_id: null, status_summary: "blocked" },
      { active_enrollment_id: "m1", status_summary: "blocked" }, // matrícula pendente de pagamento
      { active_enrollment_id: "m1", status_summary: "expired" },
    ]) {
      const f = cenario();
      const r = await registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => saude, agora: SEGUNDA_19H45 });
      expect(r.status).toBe("MATRICULA_INATIVA");
      expect(gravou(f.chamadas, "attendance", "insert")).toHaveLength(0);
    }
  });

  it("em_dia_registra_na_turma_do_horario_em_que_esta_matriculado", async () => {
    const f = cenario();
    const r = await registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => EM_DIA, agora: SEGUNDA_19H45 });
    expect(r).toEqual({ status: "PRESENCA_REGISTRADA", turma: "Kids" });
    const ins = gravou(f.chamadas, "attendance", "insert")[0]!.args[0] as Record<string, unknown>;
    expect(ins).toMatchObject({ student_id: "a", class_id: "c1", attended_on: "2026-11-09", source: "manual", created_by: "u1" });
  });

  it("inadimplente_registra_com_aviso_de_pendencia", async () => {
    const f = cenario();
    const r = await registrarPresencaManual(
      entrada,
      { supabase: f.cliente, saude: async () => ({ active_enrollment_id: "m1", status_summary: "late" }), agora: SEGUNDA_19H45 },
    );
    expect(r.status).toBe("PRESENCA_COM_PENDENCIA");
    expect(gravou(f.chamadas, "attendance", "insert")).toHaveLength(1);
  });

  it("fora_do_horario_a_presenca_fica_avulsa_sem_turma", async () => {
    const f = cenario({ classes: { data: [] } });
    const r = await registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => EM_DIA, agora: SABADO_23H17 });
    expect(r).toEqual({ status: "PRESENCA_REGISTRADA", turma: null });
    const ins = gravou(f.chamadas, "attendance", "insert")[0]!.args[0] as Record<string, unknown>;
    expect(ins["class_id"]).toBeNull();
  });

  it("o_dia_gravado_e_o_de_brasilia_mesmo_com_o_utc_no_dia_seguinte", async () => {
    const f = cenario({ classes: { data: [] } });
    await registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => EM_DIA, agora: SABADO_23H17 });
    const ins = gravou(f.chamadas, "attendance", "insert")[0]!.args[0] as Record<string, unknown>;
    expect(ins["attended_on"]).toBe("2026-11-07"); // sábado, e não domingo (UTC)
  });

  it("chamada_da_turma_usa_a_turma_informada", async () => {
    const f = cenario({ classes: (m: string[]) => (m.includes("maybeSingle") ? { data: { id: "c9", name: "Grappling" } } : { data: [] }) });
    const r = await registrarPresencaManual(
      { ...entrada, classId: "c9" },
      { supabase: f.cliente, saude: async () => EM_DIA, agora: SEGUNDA_19H45 },
    );
    expect(r).toEqual({ status: "PRESENCA_REGISTRADA", turma: "Grappling" });
    expect((gravou(f.chamadas, "attendance", "insert")[0]!.args[0] as Record<string, unknown>)["class_id"]).toBe("c9");
  });

  it("turma_informada_inexistente_ou_desativada_e_recusada", async () => {
    const f = cenario({ classes: { data: null } });
    const r = await registrarPresencaManual(
      { ...entrada, classId: "c9" },
      { supabase: f.cliente, saude: async () => EM_DIA, agora: SEGUNDA_19H45 },
    );
    expect(r.status).toBe("TURMA_INVALIDA");
  });

  it("segunda_presenca_no_mesmo_dia_nao_duplica", async () => {
    const f = cenario({ attendance: { data: { id: "ja" } } });
    const r = await registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => EM_DIA, agora: SEGUNDA_19H45 });
    expect(r.status).toBe("ALREADY_PRESENT");
    expect(gravou(f.chamadas, "attendance", "insert")).toHaveLength(0);
  });

  it("conflito_de_gravacao_simultanea_vira_ja_presente", async () => {
    const f = cenario({ attendance: (m: string[]) => (m.includes("insert") ? { error: { code: "23505" } } : { data: null }) });
    const r = await registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => EM_DIA, agora: SEGUNDA_19H45 });
    expect(r.status).toBe("ALREADY_PRESENT");
  });

  it("erro_do_banco_nao_vira_presenca", async () => {
    const f = cenario({ attendance: (m: string[]) => (m.includes("insert") ? { error: new Error("banco fora") } : { data: null }) });
    await expect(
      registrarPresencaManual(entrada, { supabase: f.cliente, saude: async () => EM_DIA, agora: SEGUNDA_19H45 }),
    ).rejects.toThrow("banco fora");
  });
});
