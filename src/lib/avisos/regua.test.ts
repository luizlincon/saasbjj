import { describe, expect, it } from "vitest";
import { avisosDevidos, chaveAviso, type CobrancaRegua } from "./regua";

const HOJE = "2026-11-03";
const base: CobrancaRegua = {
  id: "c1",
  dueDate: "2026-11-04",
  status: "pendente",
  matriculaStatus: "ativa",
  alunoStatus: "ativo",
};
const com = (p: Partial<CobrancaRegua>): CobrancaRegua => ({ ...base, ...p });

describe("avisosDevidos", () => {
  it("vence_amanha_gera_lembrete_de_vespera", () => {
    expect(avisosDevidos(base, HOJE)).toEqual([{ tipo: "lembrete_vespera", n: 0, diasAtraso: 0 }]);
  });

  it("vence_hoje_gera_vencimento", () => {
    expect(avisosDevidos(com({ dueDate: "2026-11-03" }), HOJE)).toEqual([
      { tipo: "vencimento", n: 0, diasAtraso: 0 },
    ]);
  });

  it.each([
    ["2026-11-02", 0, 1],
    ["2026-11-01", 0, 2],
    ["2026-10-31", 3, 3],
    ["2026-10-28", 3, 6],
    ["2026-10-27", 7, 7],
    ["2026-10-20", 7, 14],
  ])("pendente_vencida_em_%s_vira_atraso_nivel_%i_com_%i_dias", (dueDate, n, diasAtraso) => {
    expect(avisosDevidos(com({ dueDate }), HOJE)).toEqual([{ tipo: "atraso", n, diasAtraso }]);
  });

  it("status_vencido_com_data_de_hoje_e_atraso_nivel_0", () => {
    expect(avisosDevidos(com({ status: "vencido", dueDate: "2026-11-03" }), HOJE)).toEqual([
      { tipo: "atraso", n: 0, diasAtraso: 0 },
    ]);
  });

  it("vence_daqui_a_tres_dias_nao_gera_nada", () => {
    expect(avisosDevidos(com({ dueDate: "2026-11-06" }), HOJE)).toEqual([]);
  });

  it.each(["pago", "cancelado", "estornado"] as const)("cobranca_%s_nao_gera_nada", (status) => {
    expect(avisosDevidos(com({ status, dueDate: "2026-10-20" }), HOJE)).toEqual([]);
  });

  it.each(["pendente", "suspensa", "cancelada", "encerrada"])(
    "matricula_%s_nao_gera_nada",
    (matriculaStatus) => {
      expect(avisosDevidos(com({ matriculaStatus }), HOJE)).toEqual([]);
    },
  );

  it.each(["inativo", "suspenso", "cancelado"])("aluno_%s_nao_gera_nada", (alunoStatus) => {
    expect(avisosDevidos(com({ alunoStatus }), HOJE)).toEqual([]);
  });

  it("aluno_inadimplente_e_elegivel", () => {
    expect(avisosDevidos(com({ alunoStatus: "inadimplente" }), HOJE)).toHaveLength(1);
  });
});

describe("chaveAviso", () => {
  const p = {
    tipo: "atraso",
    chargeId: "c1",
    n: 3,
    destinatarioId: "g1",
    canal: "whatsapp",
  } as const;

  it("tem_o_formato_tipo_cobranca_nivel_destinatario_canal", () => {
    expect(chaveAviso(p)).toBe("atraso:c1:3:g1:whatsapp");
  });

  it("canais_diferentes_geram_chaves_diferentes", () => {
    expect(chaveAviso({ ...p, canal: "email" })).not.toBe(chaveAviso(p));
  });
});
