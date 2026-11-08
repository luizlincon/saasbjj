import { describe, expect, it } from "vitest";
import {
  GRAU_MAXIMO,
  LIMITE_ALUNOS_GRADUACAO,
  avaliarLinha,
  linhasParaGravar,
  ordemDaFaixa,
  planejarLote,
  rotuloMotivo,
  validarGraduacao,
} from "./lote";

describe("ordemDaFaixa", () => {
  it("segue_a_ordem_de_BELTS_branca_a_vermelha", () => {
    expect(ordemDaFaixa("branca")).toBeLessThan(ordemDaFaixa("azul"));
    expect(ordemDaFaixa("azul")).toBeLessThan(ordemDaFaixa("marrom"));
    expect(ordemDaFaixa("preta")).toBeLessThan(ordemDaFaixa("vermelha"));
    // kids: cinza, amarela, laranja, verde ficam entre branca e azul
    expect(ordemDaFaixa("cinza")).toBeGreaterThan(ordemDaFaixa("branca"));
    expect(ordemDaFaixa("verde")).toBeLessThan(ordemDaFaixa("azul"));
  });
});

describe("validarGraduacao", () => {
  const base = { beltAtual: "azul" as const, degreeAtual: 2 };

  it("aceita_subir_de_faixa", () => {
    expect(validarGraduacao({ ...base, beltNova: "roxa", degreeNovo: 0 })).toEqual({ ok: true });
  });

  it("aceita_subir_de_grau_na_mesma_faixa", () => {
    expect(validarGraduacao({ ...base, beltNova: "azul", degreeNovo: 3 })).toEqual({ ok: true });
  });

  it("recusa_igual", () => {
    expect(validarGraduacao({ ...base, beltNova: "azul", degreeNovo: 2 })).toEqual({
      ok: false,
      motivo: "igual",
    });
  });

  it("recusa_retrocesso_de_faixa", () => {
    expect(validarGraduacao({ ...base, beltNova: "branca", degreeNovo: 4 })).toEqual({
      ok: false,
      motivo: "retrocesso",
    });
  });

  it("recusa_retrocesso_de_grau_na_mesma_faixa", () => {
    expect(validarGraduacao({ ...base, beltNova: "azul", degreeNovo: 1 })).toEqual({
      ok: false,
      motivo: "retrocesso",
    });
  });

  it("trata_faixa_kids_pela_ordem_de_BELTS", () => {
    expect(
      validarGraduacao({ beltAtual: "cinza", degreeAtual: 0, beltNova: "amarela", degreeNovo: 0 })
        .ok,
    ).toBe(true);
    expect(
      validarGraduacao({ beltAtual: "verde", degreeAtual: 0, beltNova: "laranja", degreeNovo: 0 }),
    ).toEqual({
      ok: false,
      motivo: "retrocesso",
    });
  });

  it.each([-1, 7, 1.5, Number.NaN])("recusa_grau_invalido_%s", (grau) => {
    expect(validarGraduacao({ ...base, beltNova: "roxa", degreeNovo: grau })).toEqual({
      ok: false,
      motivo: "grau_invalido",
    });
  });

  it("aceita_graus_de_0_a_4_e_recusa_5", () => {
    for (const g of [0, 1, 2, 3, 4])
      expect(
        validarGraduacao({ beltAtual: "branca", degreeAtual: 0, beltNova: "preta", degreeNovo: g })
          .ok,
      ).toBe(true);
  });

  it("grau_invalido_vem_antes_de_igual", () => {
    expect(
      validarGraduacao({ beltAtual: "azul", degreeAtual: 9, beltNova: "azul", degreeNovo: 9 }),
    ).toEqual({
      ok: false,
      motivo: "grau_invalido",
    });
  });
});

describe("avaliarLinha / planejarLote", () => {
  const linhas = [
    {
      studentId: "luis",
      beltAtual: "roxa" as const,
      degreeAtual: 3,
      beltNova: "marrom" as const,
      degreeNovo: 0,
    },
    {
      studentId: "leo",
      beltAtual: "marrom" as const,
      degreeAtual: 2,
      beltNova: "preta" as const,
      degreeNovo: 0,
    },
    {
      studentId: "lincon",
      beltAtual: "azul" as const,
      degreeAtual: 1,
      beltNova: "branca" as const,
      degreeNovo: 0,
    },
    {
      studentId: "ana",
      beltAtual: "azul" as const,
      degreeAtual: 1,
      beltNova: "azul" as const,
      degreeNovo: 1,
    },
    {
      studentId: "bia",
      beltAtual: "azul" as const,
      degreeAtual: 1,
      beltNova: "roxa" as const,
      degreeNovo: 7,
    },
  ];

  it("separa_validas_e_recusadas_com_motivo", () => {
    const { validas, recusadas } = planejarLote(linhas, { permitirRetrocesso: false });
    expect(validas.map((l) => l.studentId)).toEqual(["luis", "leo"]);
    expect(recusadas.map((l) => [l.studentId, l.motivo])).toEqual([
      ["lincon", "retrocesso"],
      ["ana", "igual"],
      ["bia", "grau_invalido"],
    ]);
  });

  it("com_retrocesso_permitido_so_o_retrocesso_vira_valido_igual_e_grau_invalido_continuam_recusados", () => {
    const { validas, recusadas } = planejarLote(linhas, { permitirRetrocesso: true });
    expect(validas.map((l) => l.studentId)).toEqual(["luis", "leo", "lincon"]);
    expect(recusadas.map((l) => [l.studentId, l.motivo])).toEqual([
      ["ana", "igual"],
      ["bia", "grau_invalido"],
    ]);
  });

  it("avaliarLinha_aplica_a_mesma_regra_a_uma_linha", () => {
    expect(avaliarLinha(linhas[2]!, { permitirRetrocesso: false })).toEqual({
      ok: false,
      motivo: "retrocesso",
    });
    expect(avaliarLinha(linhas[2]!, { permitirRetrocesso: true })).toEqual({ ok: true });
  });

  it("lote_vazio_nao_quebra", () => {
    expect(planejarLote([], { permitirRetrocesso: false })).toEqual({ validas: [], recusadas: [] });
  });
});

describe("rotuloMotivo", () => {
  it("traduz_os_motivos", () => {
    expect(rotuloMotivo("igual")).toMatch(/já está/i);
    expect(rotuloMotivo("retrocesso")).toMatch(/retroced/i);
    expect(rotuloMotivo("grau_invalido")).toMatch(/grau/i);
  });
});

describe("linhasParaGravar", () => {
  const alunos = [
    { id: "a", belt: "azul" as const, degree: 1 },
    { id: "b", belt: "branca" as const, degree: 0 },
    { id: "c", belt: "roxa" as const, degree: 0 },
  ];

  it("monta_so_as_linhas_selecionadas_que_tem_nova_faixa_escolhida", () => {
    const linhas = linhasParaGravar(alunos, new Set(["a", "b"]), {
      a: { belt: "roxa", degree: 0 },
      c: { belt: "marrom", degree: 0 },
    });
    expect(linhas).toEqual([
      { studentId: "a", beltAtual: "azul", degreeAtual: 1, beltNova: "roxa", degreeNovo: 0 },
    ]);
  });

  it("nada_selecionado_nao_gera_linhas", () => {
    expect(linhasParaGravar(alunos, new Set(), { a: { belt: "roxa", degree: 0 } })).toEqual([]);
  });
});

describe("limites do lote", () => {
  it("grau_maximo_e_4_e_a_selecao_e_de_500_como_o_servidor", () => {
    expect(GRAU_MAXIMO).toBe(4);
    expect(LIMITE_ALUNOS_GRADUACAO).toBe(500);
    expect(rotuloMotivo("grau_invalido")).toContain("0 a 4");
  });
});

describe("faixas infantis", () => {
  it("cinza_e_branca_fica_entre_a_branca_e_a_cinza_e_verde_e_preta_antes_da_azul", () => {
    expect(ordemDaFaixa("branca")).toBeLessThan(ordemDaFaixa("cinza_e_branca"));
    expect(ordemDaFaixa("cinza_e_branca")).toBeLessThan(ordemDaFaixa("cinza"));
    expect(ordemDaFaixa("verde_e_preta")).toBeLessThan(ordemDaFaixa("azul"));
  });
  it("grau_5_e_recusado", () => {
    expect(
      validarGraduacao({ beltAtual: "branca", degreeAtual: 0, beltNova: "azul", degreeNovo: 5 }),
    ).toEqual({ ok: false, motivo: "grau_invalido" });
  });
});
