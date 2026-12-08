import { describe, expect, it } from "vitest";
import { buscarNoMenu, normalizar, PALAVRAS, type ItemBuscavel } from "./busca-menu";

const itens: ItemBuscavel[] = [
  { to: "/painel", label: "Painel" },
  { to: "/financeiro", label: "Financeiro", grupo: "Financeiro" },
  { to: "/inadimplencia", label: "Inadimplência", grupo: "Financeiro" },
  { to: "/planos", label: "Planos", grupo: "Financeiro" },
  { to: "/cupons", label: "Cupons", grupo: "Financeiro" },
  { to: "/afiliados", label: "Afiliados", grupo: "Financeiro" },
  { to: "/avisos", label: "Avisos", grupo: "Comunicação" },
  { to: "/whatsapp", label: "WhatsApp", grupo: "Comunicação" },
  { to: "/alunos", label: "Alunos", grupo: "Alunos e matrículas" },
];

describe("buscarNoMenu", () => {
  it("ignora acento e caixa", () => {
    expect(normalizar("  Inadimplência ")).toBe("inadimplencia");
    expect(buscarNoMenu(itens, "INADIMPLENCIA")[0]?.to).toBe("/inadimplencia");
  });

  it("acha pela palavra-chave, não só pelo nome", () => {
    expect(buscarNoMenu(itens, "comissão")[0]?.to).toBe("/afiliados");
    expect(buscarNoMenu(itens, "zap")[0]?.to).toBe("/whatsapp");
    expect(buscarNoMenu(itens, "devedor")[0]?.to).toBe("/inadimplencia");
  });

  it("exige todas as palavras, em qualquer ordem", () => {
    const r = buscarNoMenu(itens, "cobranca atraso");
    expect(r.map((x) => x.to)).toContain("/inadimplencia");
    expect(buscarNoMenu(itens, "atraso kimono")).toEqual([]);
  });

  it("traz as telas do mesmo grupo como relacionadas, depois das diretas", () => {
    const r = buscarNoMenu(itens, "inadimplencia");
    expect(r[0]).toMatchObject({ to: "/inadimplencia", tipo: "direto" });
    const rel = r.filter((x) => x.tipo === "relacionado").map((x) => x.to);
    expect(rel).toContain("/planos");
    expect(rel).not.toContain("/avisos");
    expect(r.filter((x) => x.to === "/inadimplencia")).toHaveLength(1);
  });

  it("limita os relacionados e devolve vazio sem busca útil", () => {
    expect(buscarNoMenu(itens, "inadimplencia", 2).filter((x) => x.tipo === "relacionado")).toHaveLength(2);
    expect(buscarNoMenu(itens, "")).toEqual([]);
    expect(buscarNoMenu(itens, "a")).toEqual([]);
    expect(buscarNoMenu(itens, "xyzxyz")).toEqual([]);
  });

  it("nome exato vem antes de palavra-chave", () => {
    const r = buscarNoMenu(itens, "alunos");
    expect(r[0]?.to).toBe("/alunos");
  });

  it("só devolve telas recebidas (quem não vê a tela não a acha)", () => {
    expect(buscarNoMenu(itens.filter((i) => i.to !== "/afiliados"), "comissao").map((x) => x.to)).not.toContain("/afiliados");
  });

  it("todo caminho de PALAVRAS é uma tela com formato válido", () => {
    for (const to of Object.keys(PALAVRAS)) expect(to.startsWith("/")).toBe(true);
  });
});
