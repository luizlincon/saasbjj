import { describe, expect, it } from "vitest";
import {
  imagemSegura,
  maiorSequenciaDeSemanas,
  medalhasParaConceder,
  medalhaValeParaPerfil,
  melhorMesDePresencas,
  progressoDaMedalha,
  textoDoCriterio,
  valorDoCriterio,
  type EstatisticasDoAluno,
  type MedalhaDef,
} from "./quest-medalhas";

const zero: EstatisticasDoAluno = {
  presencasTotal: 0,
  maiorSequenciaSemanas: 0,
  desafiosAprovados: 0,
  melhorMes: 0,
  graduacoes: 0,
};

const def = (
  p: Partial<MedalhaDef> & Pick<MedalhaDef, "id" | "criterio_tipo" | "criterio_valor">,
): MedalhaDef => ({
  codigo: p.id,
  nome: p.id,
  descricao: "x",
  icone: "medal",
  imagem: null,
  raridade: "bronze",
  perfil: "todos",
  gas_recompensa: 0,
  ativa: true,
  ordem: 100,
  ...p,
});

describe("maiorSequenciaDeSemanas", () => {
  it("conta semanas (segunda a domingo) seguidas e guarda a maior", () => {
    // semanas de 2026-11-02, 11-09, 11-16 seguidas; depois um buraco; depois 12-07 sozinha
    const datas = ["2026-11-03", "2026-11-10", "2026-11-12", "2026-11-22", "2026-12-08"];
    expect(maiorSequenciaDeSemanas(datas)).toBe(3);
  });
  it("duas presenças na mesma semana valem uma", () => {
    expect(maiorSequenciaDeSemanas(["2026-11-02", "2026-11-04", "2026-11-06"])).toBe(1);
  });
  it("sem presenças ou com datas inválidas: 0", () => {
    expect(maiorSequenciaDeSemanas([])).toBe(0);
    expect(maiorSequenciaDeSemanas(["lixo", "2026-13-40"])).toBe(0);
  });
  it("a sequência antiga continua valendo mesmo que a atual tenha quebrado", () => {
    const datas = ["2026-01-05", "2026-01-12", "2026-01-19", "2026-01-26", "2026-12-01"];
    expect(maiorSequenciaDeSemanas(datas)).toBe(4);
  });
});

describe("melhorMesDePresencas", () => {
  it("devolve o maior número de presenças em um mês", () => {
    expect(
      melhorMesDePresencas(["2026-10-01", "2026-10-03", "2026-11-02", "2026-11-04", "2026-11-09"]),
    ).toBe(3);
    expect(melhorMesDePresencas([])).toBe(0);
  });
});

describe("progressoDaMedalha", () => {
  it("mostra o andamento e só chega a 100 quando cumpre", () => {
    const d = def({ id: "a", criterio_tipo: "presencas_total", criterio_valor: 25 });
    expect(progressoDaMedalha(d, { ...zero, presencasTotal: 18 })).toEqual({
      atual: 18,
      alvo: 25,
      percentual: 72,
      cumprida: false,
    });
    expect(progressoDaMedalha(d, { ...zero, presencasTotal: 24 }).percentual).toBe(96);
    expect(progressoDaMedalha(d, { ...zero, presencasTotal: 25 })).toEqual({
      atual: 25,
      alvo: 25,
      percentual: 100,
      cumprida: true,
    });
    expect(progressoDaMedalha(d, { ...zero, presencasTotal: 90 })).toMatchObject({
      atual: 25,
      percentual: 100,
      cumprida: true,
    });
  });
  it("medalha manual nunca tem progresso nem se cumpre sozinha", () => {
    expect(
      progressoDaMedalha(def({ id: "m", criterio_tipo: "manual", criterio_valor: 1 }), {
        ...zero,
        presencasTotal: 999,
      }),
    ).toEqual({ atual: null, alvo: 1, percentual: 0, cumprida: false });
  });
  it("valor de critério inválido vira 1", () => {
    expect(
      progressoDaMedalha(def({ id: "x", criterio_tipo: "presencas_total", criterio_valor: 0 }), {
        ...zero,
        presencasTotal: 1,
      }).cumprida,
    ).toBe(true);
  });
});

describe("valorDoCriterio", () => {
  it("escolhe a estatística certa", () => {
    const e = {
      presencasTotal: 1,
      maiorSequenciaSemanas: 2,
      desafiosAprovados: 3,
      melhorMes: 4,
      graduacoes: 5,
    };
    expect(valorDoCriterio("presencas_total", e)).toBe(1);
    expect(valorDoCriterio("sequencia_semanas", e)).toBe(2);
    expect(valorDoCriterio("desafios_aprovados", e)).toBe(3);
    expect(valorDoCriterio("presencas_no_mes", e)).toBe(4);
    expect(valorDoCriterio("graduacoes", e)).toBe(5);
    expect(valorDoCriterio("manual", e)).toBeNull();
  });
});

describe("medalhasParaConceder", () => {
  const e: EstatisticasDoAluno = {
    presencasTotal: 30,
    maiorSequenciaSemanas: 8,
    desafiosAprovados: 10,
    melhorMes: 12,
    graduacoes: 1,
  };
  const defs = [
    def({ id: "primeira", criterio_tipo: "presencas_total", criterio_valor: 1 }),
    def({ id: "guerreiro", criterio_tipo: "presencas_total", criterio_valor: 25 }),
    def({ id: "guardiao", criterio_tipo: "presencas_total", criterio_valor: 100 }),
    def({
      id: "desafios",
      criterio_tipo: "desafios_aprovados",
      criterio_valor: 10,
      perfil: "kids",
    }),
    def({ id: "evento", criterio_tipo: "manual", criterio_valor: 1 }),
    def({ id: "desligada", criterio_tipo: "presencas_total", criterio_valor: 1, ativa: false }),
  ];

  it("concede só o que cumpriu, é do perfil, está ativo e não é manual", () => {
    expect(medalhasParaConceder(defs, e, new Set(), "kids").map((d) => d.id)).toEqual([
      "primeira",
      "guerreiro",
      "desafios",
    ]);
    expect(medalhasParaConceder(defs, e, new Set(), "adulto").map((d) => d.id)).toEqual([
      "primeira",
      "guerreiro",
    ]);
  });
  it("não repete o que já foi conquistado", () => {
    expect(medalhasParaConceder(defs, e, new Set(["primeira", "guerreiro"]), "adulto")).toEqual([]);
  });
  it("aluno novo, sem nada, não ganha nada", () => {
    expect(medalhasParaConceder(defs, zero, new Set(), "kids")).toEqual([]);
  });
});

describe("medalhaValeParaPerfil", () => {
  it("todos vale para os dois; kids e adulto só para o seu", () => {
    expect(medalhaValeParaPerfil({ perfil: "todos" }, "kids")).toBe(true);
    expect(medalhaValeParaPerfil({ perfil: "kids" }, "adulto")).toBe(false);
    expect(medalhaValeParaPerfil({ perfil: "adulto" }, "adulto")).toBe(true);
  });
});

describe("textoDoCriterio", () => {
  it("fala o critério em português", () => {
    expect(textoDoCriterio("presencas_total", 1)).toBe("Registrar a 1ª presença");
    expect(textoDoCriterio("presencas_total", 25)).toBe("Chegar a 25 presenças");
    expect(textoDoCriterio("sequencia_semanas", 8)).toBe("Treinar 8 semanas seguidas");
    expect(textoDoCriterio("desafios_aprovados", 1)).toBe("Ter 1 desafio aprovado");
    expect(textoDoCriterio("presencas_no_mes", 12)).toBe("Fazer 12 presenças em um mesmo mês");
    expect(textoDoCriterio("graduacoes", 1)).toContain("confirmado pelo professor");
    expect(textoDoCriterio("manual", 1)).toBe("Concedida pela equipe da Progressive");
  });
});

describe("imagemSegura", () => {
  it("aceita https e caminho do site; recusa o resto", () => {
    expect(imagemSegura("https://exemplo.com/a.png")).toBe("https://exemplo.com/a.png");
    expect(imagemSegura("/checkmat-quest/medalha.png")).toBe("/checkmat-quest/medalha.png");
    expect(imagemSegura("javascript:alert(1)")).toBeNull();
    expect(imagemSegura("data:image/png;base64,AAAA")).toBeNull();
    expect(imagemSegura("http://exemplo.com/a.png")).toBeNull();
    expect(imagemSegura("//exemplo.com/a.png")).toBeNull();
    expect(imagemSegura("")).toBeNull();
    expect(imagemSegura(null)).toBeNull();
  });
});
