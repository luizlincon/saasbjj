import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { coresDaFaixa, type Belt } from "@/lib/checkmat";
import type { ItemVisual } from "@/lib/quest-visual";
import { CODIGOS_COM_ARTE } from "./arte-itens";
import { FrenzyPersonalizado } from "./FrenzyPersonalizado";

const item = (
  codigo: string,
  slot: ItemVisual["slot"],
  extra: Partial<ItemVisual> = {},
): ItemVisual => ({ id: codigo, codigo, slot, camada: null, raridade: "bronze", ...extra });
const desenhar = (faixa: Belt, grau: number, itens: ItemVisual[] = []) =>
  renderToStaticMarkup(createElement(FrenzyPersonalizado, { faixa, grau, itens }));
const posicao = (html: string, trecho: string) => html.indexOf(trecho);
/** O HTML sem os ids gerados (cada instância tem o seu), para comparar a faixa com e sem itens. */
const semIds = (html: string) => html.replace(/faixa-[A-Za-z0-9]+/g, "faixa-ID");
const camada = (html: string, nome: string) => {
  const ini = html.indexOf(`data-camada="${nome}"`);
  if (ini < 0) return "";
  const fim = html.indexOf("</svg>", ini);
  return html.slice(ini, fim);
};

describe("FrenzyPersonalizado: ordem das camadas", () => {
  it("ordem fixa: capa atrás → Flowzinho → itens da frente → faixa real (cor e graus) por último", () => {
    const html = desenhar("azul", 2, [
      item("capa-do-campeao", "acessorio"),
      item("bone-progressive", "chapeu"),
      item("patch-guerreiro", "patch"),
    ]);
    const marcas = [
      'data-camada="atras"',
      "<img",
      'data-camada="frente"',
      'data-camada="faixa-cor"',
      'data-camada="faixa"',
    ].map((m) => posicao(html, m));
    expect(marcas.every((p) => p >= 0)).toBe(true);
    expect([...marcas].sort((a, b) => a - b)).toEqual(marcas);
    // a capa está só na camada de trás; chapéu e patch só na da frente
    expect(camada(html, "atras")).toContain("capa-do-campeao");
    expect(camada(html, "frente")).toContain("bone-progressive");
    expect(camada(html, "frente")).not.toContain("capa-do-campeao");
  });

  it("dentro da frente: patch antes de óculos antes de chapéu (o chapéu por cima)", () => {
    const frente = camada(
      desenhar("azul", 0, [
        item("bone-progressive", "chapeu"),
        item("oculos-retro", "oculos"),
        item("patch-guerreiro", "patch"),
        item("detalhe-laranja-no-kimono", "kimono"),
      ]),
      "frente",
    );
    const ordem = [
      "detalhe-laranja-no-kimono",
      "patch-guerreiro",
      "oculos-retro",
      "bone-progressive",
    ].map((c) => posicao(frente, c));
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
  });
});

describe("FrenzyPersonalizado: a faixa real nunca depende dos itens", () => {
  it("com ou sem itens (inclusive kimono e acessório), a camada da faixa é idêntica", () => {
    const sem = desenhar("roxa", 3);
    const com = desenhar("roxa", 3, [
      item("detalhe-laranja-no-kimono", "kimono"),
      item("bordado-dourado-no-kimono", "acessorio"),
      item("capa-do-campeao", "acessorio"),
      item("coroa-de-ouro", "chapeu"),
    ]);
    expect(semIds(camada(com, "faixa-cor"))).toEqual(semIds(camada(sem, "faixa-cor")));
    expect(camada(com, "faixa")).toEqual(camada(sem, "faixa"));
  });

  it("a cor vem da faixa real do aluno (e a listra das infantis bicolores)", () => {
    expect(camada(desenhar("azul", 0), "faixa-cor")).toContain(coresDaFaixa("azul").base);
    expect(camada(desenhar("roxa", 0), "faixa-cor")).toContain(coresDaFaixa("roxa").base);
    const bicolor = camada(desenhar("cinza_e_preta", 0), "faixa-cor");
    expect(bicolor).toContain(coresDaFaixa("cinza_e_preta").base);
    expect(bicolor).toContain('stroke="#0D0D0F"');
    expect(camada(desenhar("azul", 0), "faixa-cor")).not.toContain('stroke="#0D0D0F"');
  });

  it("faixa branca não recebe cor (já é a do Flowzinho); as outras recebem", () => {
    expect(desenhar("branca", 1)).not.toContain("faixa-cor");
    expect(desenhar("azul", 1)).toContain("faixa-cor");
  });

  it("graus: tantas marcas acesas quantos graus o aluno tem, no máximo 4", () => {
    const acesos = (g: number) =>
      (camada(desenhar("azul", g), "faixa").match(/data-grau="aceso"/g) ?? []).length;
    const apagados = (g: number) =>
      (camada(desenhar("azul", g), "faixa").match(/data-grau="apagado"/g) ?? []).length;
    expect([0, 1, 2, 3, 4].map(acesos)).toEqual([0, 1, 2, 3, 4]);
    expect([0, 1, 2, 3, 4].map(apagados)).toEqual([4, 3, 2, 1, 0]);
    expect(acesos(9)).toBe(4);
    expect(acesos(-2)).toBe(0);
  });
});

describe("FrenzyPersonalizado: arte dos itens", () => {
  it("os 24 itens do catálogo inicial têm desenho próprio", () => {
    const iniciais = [
      "bone-progressive",
      "oculos-retro",
      "broche-do-gorila",
      "patch-iniciante",
      "faixa-de-cabeca",
      "pulseira-de-treino",
      "bandana-preta",
      "chapeu-de-explorador",
      "oculos-de-campeao",
      "broche-da-constancia",
      "patch-guerreiro",
      "colar-do-tatame",
      "detalhe-laranja-no-kimono",
      "capuz-do-mestre",
      "coroa-de-ouro",
      "oculos-dourados",
      "broche-diamante",
      "patch-lendario",
      "capa-do-campeao",
      "bordado-dourado-no-kimono",
      "trofeu-de-evento",
      "medalha-comemorativa",
      "chapeu-de-festa",
      "patch-aniversario",
    ];
    expect(iniciais).toHaveLength(24);
    expect(iniciais.filter((c) => !CODIGOS_COM_ARTE.includes(c))).toEqual([]);
  });

  it("item com camada PNG usa a imagem no quadro 441×720 em vez do desenho", () => {
    const html = desenhar("azul", 1, [
      item("bone-progressive", "chapeu", { camada: "https://exemplo.com/bone.png" }),
    ]);
    expect(camada(html, "frente")).toContain("<image");
    expect(camada(html, "frente")).toContain("https://exemplo.com/bone.png");
    expect(camada(html, "frente")).toContain('width="441"');
    expect(camada(html, "frente")).toContain('height="720"');
    expect(camada(html, "frente")).not.toContain("<text");
  });

  it("item novo, sem desenho, ganha a peça genérica do tipo (nunca some)", () => {
    const html = desenhar("azul", 1, [
      item("item-que-ainda-nao-tem-arte", "chapeu", { raridade: "ouro" }),
    ]);
    expect(camada(html, "frente")).toContain('data-item="item-que-ainda-nao-tem-arte"');
    expect(camada(html, "frente")).toContain("<path");
  });

  it("sem itens: camadas vazias, mas a faixa real continua", () => {
    const html = desenhar("verde", 2);
    expect(camada(html, "atras")).not.toContain("<g");
    expect(camada(html, "frente")).not.toContain("<g");
    expect(html).toContain("faixa-cor");
  });
});
