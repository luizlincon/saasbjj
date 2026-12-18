import { describe, expect, it } from "vitest";
import { agruparFunil, custos, juntarGasto, linkParaAnuncio, razao, SEM_ORIGEM, totalizar } from "./funil";

describe("agruparFunil", () => {
  it("agrupa por campanha sem diferenciar maiúsculas e soma a receita dos pagantes", () => {
    const l = agruparFunil([
      { etapa: "visitantes", campanha: "Janeiro" },
      { etapa: "visitantes", campanha: " janeiro " },
      { etapa: "leads", campanha: "JANEIRO" },
      { etapa: "iniciadas", campanha: "janeiro" },
      { etapa: "pagantes", campanha: "janeiro", valor: 149.9 },
      { etapa: "pagantes", campanha: "janeiro", valor: 100.1 },
    ]);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ visitantes: 2, leads: 1, iniciadas: 1, pagantes: 2, receita: 250, gasto: null });
  });

  it("sem campanha: usa a origem; sem nada vira '(sem origem)'", () => {
    const l = agruparFunil([
      { etapa: "leads", campanha: null, origem: "instagram" },
      { etapa: "leads", campanha: "", origem: null },
    ]);
    expect(l.map((x) => x.campanha).sort()).toEqual([SEM_ORIGEM, "(instagram, sem campanha)"].sort());
  });

  it("ordena por quem trouxe mais pagantes", () => {
    const l = agruparFunil([
      { etapa: "visitantes", campanha: "A" },
      { etapa: "visitantes", campanha: "A" },
      { etapa: "pagantes", campanha: "B", valor: 100 },
    ]);
    expect(l.map((x) => x.campanha)).toEqual(["B", "A"]);
  });
});

describe("juntarGasto", () => {
  const linhas = agruparFunil([
    { etapa: "leads", campanha: "Janeiro" },
    { etapa: "leads", campanha: "Fevereiro" },
  ]);

  it("liga o gasto pelo nome e separa o que não tem correspondência (nada se perde)", () => {
    const r = juntarGasto(linhas, [
      { campanha: "janeiro", gasto: 120.5 },
      { campanha: "Campanha sem visita", gasto: 80 },
      { campanha: "JANEIRO", gasto: 10 },
    ]);
    expect(r.linhas.find((l) => l.campanha === "Janeiro")!.gasto).toBe(130.5);
    expect(r.linhas.find((l) => l.campanha === "Fevereiro")!.gasto).toBeNull();
    expect(r.semCorrespondencia).toBe(80);
    expect(r.total).toBe(210.5);
  });
});

describe("custos e razões", () => {
  it("sem base não há número (nunca NaN nem Infinity)", () => {
    expect(razao(10, 0)).toBeNull();
    expect(custos(null, { leads: 5, iniciadas: 2, pagantes: 1, receita: 100 })).toEqual({ cpl: null, custoPorIniciada: null, cac: null, roas: null });
    expect(custos(0, { leads: 5, iniciadas: 2, pagantes: 1, receita: 100 }).cac).toBeNull();
    expect(custos(100, { leads: 0, iniciadas: 0, pagantes: 0, receita: 0 })).toEqual({ cpl: null, custoPorIniciada: null, cac: null, roas: 0 });
  });

  it("calcula custo por lead, por iniciada, CAC e retorno", () => {
    expect(custos(300, { leads: 10, iniciadas: 6, pagantes: 3, receita: 450 })).toEqual({ cpl: 30, custoPorIniciada: 50, cac: 100, roas: 1.5 });
  });

  it("totalizar soma as linhas", () => {
    const t = totalizar(agruparFunil([{ etapa: "pagantes", campanha: "A", valor: 10.1 }, { etapa: "pagantes", campanha: "B", valor: 20.2 }, { etapa: "visitantes", campanha: "B" }]));
    expect(t).toEqual({ visitantes: 1, leads: 0, iniciadas: 0, pagantes: 2, receita: 30.3 });
  });
});

describe("linkParaAnuncio", () => {
  it("monta o link com os parâmetros do Meta", () => {
    expect(linkParaAnuncio("https://site.com/", "/aula-experimental")).toBe("https://site.com/aula-experimental?utm_source=facebook&utm_medium=cpc&utm_campaign={{campaign.name}}&utm_content={{ad.name}}");
  });
});

describe("linkParaAnuncio com academia", () => {
  it("acrescenta a=<slug> ao link do anúncio", () => {
    expect(linkParaAnuncio("https://site.com", "/matricula", "gb")).toMatch(/&a=gb$/);
    expect(linkParaAnuncio("https://site.com", "/matricula")).not.toContain("&a=");
  });
});
