import { describe, expect, it } from "vitest";
import {
  alternarEquipado,
  camadasDoGorila,
  CODIGOS_ATRAS,
  itensEquipados,
  ORDEM_DA_FRENTE,
  QUADRO,
  type ItemVisual,
} from "./quest-visual";

const item = (
  id: string,
  slot: ItemVisual["slot"],
  extra: Partial<ItemVisual> = {},
): ItemVisual => ({ id, codigo: id, slot, camada: null, raridade: "bronze", ...extra });

describe("camadasDoGorila", () => {
  it("empilha na ordem fixa: kimono, patch, broche, comemorativo, acessório, óculos e chapéu por último", () => {
    const itens = [
      item("chapeu", "chapeu"),
      item("oculos", "oculos"),
      item("acessorio", "acessorio"),
      item("comem", "comemorativo"),
      item("broche", "broche"),
      item("patch", "patch"),
      item("kimono", "kimono"),
    ];
    expect(camadasDoGorila(itens).frente.map((i) => i.slot)).toEqual([
      "kimono",
      "patch",
      "broche",
      "comemorativo",
      "acessorio",
      "oculos",
      "chapeu",
    ]);
  });

  it("a ordem não depende da ordem em que os itens chegam", () => {
    const a = camadasDoGorila([item("1", "chapeu"), item("2", "kimono")]).frente.map((i) => i.id);
    const b = camadasDoGorila([item("2", "kimono"), item("1", "chapeu")]).frente.map((i) => i.id);
    expect(a).toEqual(b);
  });

  it("a capa vai atrás do corpo; o resto na frente", () => {
    const c = camadasDoGorila([item("capa-do-campeao", "acessorio"), item("oculos", "oculos")]);
    expect(c.atras.map((i) => i.id)).toEqual(["capa-do-campeao"]);
    expect(c.frente.map((i) => i.id)).toEqual(["oculos"]);
  });

  it("uma peça por tipo: o segundo item do mesmo tipo é ignorado", () => {
    const c = camadasDoGorila([item("a", "chapeu"), item("b", "chapeu")]);
    expect(c.frente.map((i) => i.id)).toEqual(["a"]);
  });

  it("sem itens: nada em nenhuma camada; tipo desconhecido é ignorado", () => {
    expect(camadasDoGorila([])).toEqual({ atras: [], frente: [] });
    expect(camadasDoGorila([item("x", "inexistente" as never)])).toEqual({ atras: [], frente: [] });
  });

  it("todos os tipos de item têm lugar na ordem (nenhum fica de fora)", () => {
    expect([...ORDEM_DA_FRENTE].sort()).toEqual([
      "acessorio",
      "broche",
      "chapeu",
      "comemorativo",
      "kimono",
      "oculos",
      "patch",
    ]);
    expect(CODIGOS_ATRAS.has("capa-do-campeao")).toBe(true);
  });

  it("o quadro é o do Flowzinho (441×720), tamanho exigido para a imagem de camada", () => {
    expect(QUADRO).toEqual({ largura: 441, altura: 720 });
  });
});

describe("itensEquipados", () => {
  const colecao = [
    { ...item("c1", "chapeu"), obtido: true },
    { ...item("o1", "oculos"), obtido: false },
    { ...item("b1", "broche"), obtido: true },
  ];
  it("devolve só o que o aluno tem e equipou, no tipo certo", () => {
    expect(itensEquipados({ chapeu: "c1", broche: "b1" }, colecao).map((i) => i.id)).toEqual([
      "c1",
      "b1",
    ]);
  });
  it("nunca veste o que o aluno não tem, nem item de outro tipo, nem id desconhecido", () => {
    expect(itensEquipados({ oculos: "o1" }, colecao)).toEqual([]);
    expect(itensEquipados({ oculos: "c1" }, colecao)).toEqual([]);
    expect(itensEquipados({ chapeu: "nao-existe" }, colecao)).toEqual([]);
  });
});

describe("alternarEquipado", () => {
  const chapeu = { id: "c1", slot: "chapeu" as const, obtido: true };
  const outro = { id: "c2", slot: "chapeu" as const, obtido: true };

  it("veste, troca no mesmo tipo e tira ao tocar de novo", () => {
    const a = alternarEquipado({}, chapeu);
    expect(a).toEqual({ chapeu: "c1" });
    const b = alternarEquipado(a, outro);
    expect(b).toEqual({ chapeu: "c2" });
    expect(alternarEquipado(b, outro)).toEqual({});
  });

  it("não mexe no mapa recebido e preserva os outros tipos", () => {
    const antes = { oculos: "o1" };
    const depois = alternarEquipado(antes, chapeu);
    expect(antes).toEqual({ oculos: "o1" });
    expect(depois).toEqual({ oculos: "o1", chapeu: "c1" });
  });

  it("item que o aluno não tem nunca é equipado", () => {
    expect(alternarEquipado({}, { ...chapeu, obtido: false })).toEqual({});
  });
});
