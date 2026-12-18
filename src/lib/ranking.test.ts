import { describe, expect, it } from "vitest";
import {
  classificar,
  ehAdulto,
  idadeEm,
  categoriaPorIdade,
  intervaloDoPeriodo,
  ligaDe,
  proximaLiga,
  nomeNoRanking,
  placarNoPeriodo,
  pontuar,
  segundaDaSemana,
} from "./ranking";

const soma = (e: ReturnType<typeof pontuar>) => e.reduce((t, x) => t + x.pontos, 0);

describe("segundaDaSemana", () => {
  it("segunda a domingo", () => {
    expect(segundaDaSemana("2026-12-07")).toBe("2026-12-07"); // segunda
    expect(segundaDaSemana("2026-12-13")).toBe("2026-12-07"); // domingo
    expect(segundaDaSemana("2026-12-10")).toBe("2026-12-07");
    expect(segundaDaSemana("2027-01-01")).toBe("2026-12-28"); // virada de ano
  });
});

describe("pontuar", () => {
  it("sem presença, sem pontos", () => expect(pontuar([])).toEqual([]));

  it("10 pontos por dia; dia repetido e data inválida não contam", () => {
    const e = pontuar(["2026-12-07", "2026-12-07", "lixo", "2026-13-40"]);
    expect(soma(e)).toBe(10);
  });

  it("2 aulas na semana: sem bônus", () => expect(soma(pontuar(["2026-12-07", "2026-12-09"]))).toBe(20));

  it("3ª aula da semana dá +10, no dia da 3ª aula", () => {
    const e = pontuar(["2026-12-07", "2026-12-09", "2026-12-11"]);
    expect(soma(e)).toBe(40);
    expect(e.find((x) => x.motivo === "semana")).toMatchObject({ data: "2026-12-11", pontos: 10 });
  });

  it("4ª aula da mesma semana não repete o bônus", () => {
    expect(soma(pontuar(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]))).toBe(50);
  });

  it("semanas seguidas aumentam o bônus (+5 por semana encadeada)", () => {
    const tres = (seg: string) => {
      const t = Date.parse(`${seg}T00:00:00Z`);
      return [0, 2, 4].map((n) => new Date(t + n * 86_400_000).toISOString().slice(0, 10));
    };
    const e = pontuar([...tres("2026-11-02"), ...tres("2026-11-09"), ...tres("2026-11-16")]);
    const bonus = e.filter((x) => x.motivo === "semana").map((x) => x.pontos);
    expect(bonus).toEqual([10, 15, 20]);
  });

  it("semana sem meta quebra a sequência", () => {
    const e = pontuar([
      "2026-11-02", "2026-11-04", "2026-11-06", // cumpre
      "2026-11-09", "2026-11-11", // não cumpre
      "2026-11-16", "2026-11-18", "2026-11-20", // cumpre de novo: volta ao bônus base
    ]);
    expect(e.filter((x) => x.motivo === "semana").map((x) => x.pontos)).toEqual([10, 10]);
  });

  it("o bônus de sequência tem teto", () => {
    const base = Date.parse("2026-01-05T00:00:00Z");
    const datas: string[] = [];
    for (let s = 0; s < 8; s++) for (const n of [0, 2, 4]) datas.push(new Date(base + (s * 7 + n) * 86_400_000).toISOString().slice(0, 10));
    const bonus = pontuar(datas).filter((x) => x.motivo === "semana").map((x) => x.pontos);
    expect(Math.max(...bonus)).toBe(30);
  });

  it("12 aulas no mês dá +30 na 12ª", () => {
    const dias = Array.from({ length: 12 }, (_, i) => `2026-12-${String(i + 1).padStart(2, "0")}`);
    const mes = pontuar(dias).find((x) => x.motivo === "mes");
    expect(mes).toMatchObject({ data: "2026-12-12", pontos: 30 });
    expect(pontuar(dias.slice(0, 11)).some((x) => x.motivo === "mes")).toBe(false);
  });
});

describe("período", () => {
  it("mês e ano", () => {
    expect(intervaloDoPeriodo("mes", "2026-12-10")).toEqual({ de: "2026-12-01", ate: "2026-12-10" });
    expect(intervaloDoPeriodo("ano", "2026-12-10")).toEqual({ de: "2026-01-01", ate: "2026-12-10" });
  });

  it("o placar só soma o que está na janela (inclusive nas pontas)", () => {
    const e = pontuar(["2026-11-30", "2026-12-01", "2026-12-10", "2026-12-11"]);
    expect(placarNoPeriodo(e, "2026-12-01", "2026-12-10")).toEqual({ pontos: 20, aulas: 2 });
  });

  it("o bônus entra no período em que foi conquistado, não no da semana", () => {
    // Semana de 30/11 a 06/12: 3ª aula em 02/12 -> bônus de dezembro.
    const e = pontuar(["2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(placarNoPeriodo(e, "2026-12-01", "2026-12-31").pontos).toBe(10 + 10 + 10);
    expect(placarNoPeriodo(e, "2026-11-01", "2026-11-30").pontos).toBe(10);
  });
});

describe("idade e adulto", () => {
  it("conta aniversário ainda não chegado", () => {
    expect(idadeEm("2010-12-11", "2026-12-10")).toBe(15);
    expect(idadeEm("2010-12-10", "2026-12-10")).toBe(16);
  });
  it("16 anos ou mais é adulto; criança, nulo, lixo e data futura não", () => {
    expect(ehAdulto("2010-12-10", "2026-12-10")).toBe(true);
    expect(ehAdulto("2010-12-11", "2026-12-10")).toBe(false);
    expect(ehAdulto(null, "2026-12-10")).toBe(false);
    expect(ehAdulto("xx", "2026-12-10")).toBe(false);
    expect(ehAdulto("2030-01-01", "2026-12-10")).toBe(false);
  });
});

describe("classificar", () => {
  const p = (id: string, pontos: number, aulas = 1, nome = id) => ({ id, nome, pontos, aulas });
  it("ordena por pontos; empate divide a posição e o seguinte pula", () => {
    const r = classificar([p("c", 10), p("a", 30), p("b", 30), p("d", 20)]);
    expect(r.map((x) => [x.id, x.posicao])).toEqual([["a", 1], ["b", 1], ["d", 3], ["c", 4]]);
  });
  it("desempate de exibição: mais aulas primeiro", () => {
    expect(classificar([p("a", 30, 3), p("b", 30, 5)]).map((x) => x.id)).toEqual(["b", "a"]);
  });
  it("lista vazia", () => expect(classificar([])).toEqual([]));
});

describe("nomeNoRanking", () => {
  it("primeiro nome e inicial do último sobrenome", () => {
    expect(nomeNoRanking("Maria Souza Lima")).toBe("Maria L.");
    expect(nomeNoRanking("  joão   silva ")).toBe("joão S.");
    expect(nomeNoRanking("Madonna")).toBe("Madonna");
    expect(nomeNoRanking("   ")).toBe("Aluno");
  });
});

describe("ligas", () => {
  it("sobe de liga nos limites do mês (inclusive)", () => {
    expect(ligaDe(0, "mes").id).toBe("peao");
    expect(ligaDe(39, "mes").id).toBe("peao");
    expect(ligaDe(40, "mes").id).toBe("cavalo");
    expect(ligaDe(220, "mes").id).toBe("dama");
    expect(ligaDe(9999, "mes").id).toBe("rei");
  });
  it("no ano os limites valem 10 vezes mais", () => {
    expect(ligaDe(399, "ano").id).toBe("peao");
    expect(ligaDe(400, "ano").id).toBe("cavalo");
    expect(ligaDe(3000, "ano").id).toBe("rei");
  });
  it("próxima liga e quanto falta; Rei não tem próxima", () => {
    expect(proximaLiga(0, "mes")).toMatchObject({ liga: { id: "cavalo" }, faltam: 40 });
    expect(proximaLiga(150, "mes")).toMatchObject({ liga: { id: "torre" }, faltam: 10 });
    expect(proximaLiga(300, "mes")).toBeNull();
  });
});
describe("períodos do FlowFight Quest (Fase 8)", () => {
  it("semana: de segunda-feira até hoje (domingo ainda pertence à semana que acabou)", () => {
    expect(intervaloDoPeriodo("semana", "2026-12-07")).toEqual({ de: "2026-12-07", ate: "2026-12-07" }); // segunda
    expect(intervaloDoPeriodo("semana", "2026-12-10")).toEqual({ de: "2026-12-07", ate: "2026-12-10" }); // quinta
    expect(intervaloDoPeriodo("semana", "2026-12-13")).toEqual({ de: "2026-12-07", ate: "2026-12-13" }); // domingo
  });

  it("semana que cruza o mês e o ano começa na segunda certa", () => {
    expect(intervaloDoPeriodo("semana", "2027-01-01").de).toBe("2026-12-28");
  });

  it("temporada: quadrimestre civil (jan–abr, mai–ago, set–dez), com os limites exatos", () => {
    const inicio = (hoje: string) => intervaloDoPeriodo("temporada", hoje).de;
    expect(inicio("2026-01-01")).toBe("2026-01-01");
    expect(inicio("2026-04-30")).toBe("2026-01-01");
    expect(inicio("2026-05-01")).toBe("2026-05-01");
    expect(inicio("2026-08-31")).toBe("2026-05-01");
    expect(inicio("2026-09-01")).toBe("2026-09-01");
    expect(inicio("2026-12-31")).toBe("2026-09-01");
    expect(intervaloDoPeriodo("temporada", "2026-06-15")).toEqual({ de: "2026-05-01", ate: "2026-06-15" });
  });

  it("os períodos antigos (mês e ano) continuam iguais", () => {
    expect(intervaloDoPeriodo("mes", "2026-12-10")).toEqual({ de: "2026-12-01", ate: "2026-12-10" });
    expect(intervaloDoPeriodo("ano", "2026-12-10")).toEqual({ de: "2026-01-01", ate: "2026-12-10" });
  });

  it("ligas: a semana vale um quarto do mês e a temporada vale 4 vezes", () => {
    // limites do mês: cavalo 40, bispo 100, torre 160, dama 220, rei 300
    expect(ligaDe(9, "semana").id).toBe("peao");
    expect(ligaDe(10, "semana").id).toBe("cavalo");
    expect(ligaDe(74, "semana").id).toBe("dama");
    expect(ligaDe(75, "semana").id).toBe("rei");
    expect(ligaDe(159, "temporada").id).toBe("peao");
    expect(ligaDe(160, "temporada").id).toBe("cavalo");
    expect(ligaDe(1200, "temporada").id).toBe("rei");
    // mês e ano não mudam
    expect(ligaDe(40, "mes").id).toBe("cavalo");
    expect(ligaDe(399, "ano").id).toBe("peao");
    expect(ligaDe(400, "ano").id).toBe("cavalo");
  });

  it("próxima liga acompanha a escala do período", () => {
    expect(proximaLiga(4, "semana")).toMatchObject({ faltam: 6 });
    expect(proximaLiga(150, "temporada")?.faltam).toBe(10);
    expect(proximaLiga(80, "semana")).toBeNull();
  });
});

describe("categoriaPorIdade", () => {
  it("até 15 anos é Kids; a partir de 16 é adulto (no dia do aniversário já vale)", () => {
    expect(categoriaPorIdade("2010-12-10", "2026-12-10")).toBe("adultos"); // fez 16 hoje
    expect(categoriaPorIdade("2010-12-11", "2026-12-10")).toBe("kids"); // faz 16 amanhã
    expect(categoriaPorIdade("2016-05-10", "2026-12-10")).toBe("kids");
    expect(categoriaPorIdade("1990-01-01", "2026-12-10")).toBe("adultos");
  });
  it("sem data de nascimento válida, nunca vira adulto por engano", () => {
    expect(categoriaPorIdade(null, "2026-12-10")).toBe("kids");
    expect(categoriaPorIdade("lixo", "2026-12-10")).toBe("kids");
  });
});

describe("temporada com duração configurável (Fase 9)", () => {
  it("3 meses: trimestres (jan–mar, abr–jun, jul–set, out–dez)", () => {
    const inicio = (hoje: string) => intervaloDoPeriodo("temporada", hoje, 3).de;
    expect(inicio("2026-03-31")).toBe("2026-01-01");
    expect(inicio("2026-04-01")).toBe("2026-04-01");
    expect(inicio("2026-09-30")).toBe("2026-07-01");
    expect(inicio("2026-10-01")).toBe("2026-10-01");
  });

  it("6 meses: semestres; 12 meses: o ano inteiro", () => {
    expect(intervaloDoPeriodo("temporada", "2026-06-30", 6).de).toBe("2026-01-01");
    expect(intervaloDoPeriodo("temporada", "2026-07-01", 6).de).toBe("2026-07-01");
    expect(intervaloDoPeriodo("temporada", "2026-12-31", 6).de).toBe("2026-07-01");
    expect(intervaloDoPeriodo("temporada", "2026-08-15", 12).de).toBe("2026-01-01");
  });

  it("sem informar, continua a de 4 meses", () => {
    expect(intervaloDoPeriodo("temporada", "2026-06-15")).toEqual({ de: "2026-05-01", ate: "2026-06-15" });
  });

  it("as ligas da temporada escalam com a duração (N meses valem N vezes o mês)", () => {
    // cavalo começa em 40 no mês
    expect(ligaDe(119, "temporada", 3).id).toBe("peao");
    expect(ligaDe(120, "temporada", 3).id).toBe("cavalo");
    expect(ligaDe(239, "temporada", 6).id).toBe("peao");
    expect(ligaDe(240, "temporada", 6).id).toBe("cavalo");
    expect(ligaDe(159, "temporada").id).toBe("peao");
    expect(proximaLiga(100, "temporada", 3)?.faltam).toBe(20);
  });

  it("a duração da temporada não mexe nos outros períodos", () => {
    expect(ligaDe(40, "mes", 12).id).toBe("cavalo");
    expect(ligaDe(10, "semana", 12).id).toBe("cavalo");
    expect(intervaloDoPeriodo("mes", "2026-12-10", 12)).toEqual({ de: "2026-12-01", ate: "2026-12-10" });
  });
});
