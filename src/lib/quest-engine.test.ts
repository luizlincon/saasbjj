import { describe, expect, it, vi } from "vitest";
import { criarBarramento, EVENTOS_DO_JOGO, JANELA_DE_REPETICAO_MS, perfilDoEvento, potenciaDoAparelho, VALIDADE_DA_FILA_MS } from "./quest-engine";
import { EVENTOS_DE_SOM } from "./quest-som";

describe("perfilDoEvento", () => {
  it("todo evento tem perfil e som válido", () => {
    for (const e of EVENTOS_DO_JOGO) {
      const p = perfilDoEvento(e, "total");
      expect(p.particulas).toBeGreaterThan(0);
      expect(p.flash).toBeLessThanOrEqual(0.35);
      expect(p.som === null || EVENTOS_DE_SOM.includes(p.som)).toBe(true);
    }
  });
  it("graduação é a maior festa e GÁS a menor", () => {
    expect(perfilDoEvento("GRADUATION_UNLOCKED", "total").particulas).toBeGreaterThan(perfilDoEvento("LEVEL_UP", "total").particulas);
    expect(perfilDoEvento("GAS_RECEIVED", "total").particulas).toBeLessThan(perfilDoEvento("MEDAL_UNLOCKED", "total").particulas);
  });
  it("aparelho fraco reduz e movimento reduzido tira todo o movimento", () => {
    const t = perfilDoEvento("MEDAL_UNLOCKED", "total");
    const l = perfilDoEvento("MEDAL_UNLOCKED", "leve");
    const m = perfilDoEvento("MEDAL_UNLOCKED", "minima");
    expect(l.particulas).toBeLessThan(t.particulas);
    expect(l.confete).toBe(false);
    expect(m).toMatchObject({ particulas: 0, flash: 0, aura: false, ondaDeChoque: false, confete: false, reacao: null });
    expect(m.som).toBe("medalha");
  });
  it("mistura a cor da faixa à paleta dourada", () => {
    expect(perfilDoEvento("GRADUATION_UNLOCKED", "total", { cor: "#1D4ED8" }).cores[0]).toBe("#1D4ED8");
  });
});

describe("potenciaDoAparelho", () => {
  it("decide pelo hardware", () => {
    expect(potenciaDoAparelho({ reduzirMovimento: true })).toBe("minima");
    expect(potenciaDoAparelho({ reduzirMovimento: false, nucleos: 4 })).toBe("leve");
    expect(potenciaDoAparelho({ reduzirMovimento: false, memoriaGb: 2 })).toBe("leve");
    expect(potenciaDoAparelho({ reduzirMovimento: false, semWebGL: true })).toBe("leve");
    expect(potenciaDoAparelho({ reduzirMovimento: false, nucleos: 8, memoriaGb: 8 })).toBe("total");
    expect(potenciaDoAparelho({ reduzirMovimento: false })).toBe("total");
  });
});

describe("barramento", () => {
  it("entrega aos ouvintes e permite sair", () => {
    const b = criarBarramento();
    const o = vi.fn();
    const sair = b.ouvir(o);
    b.emitir("GAS_RECEIVED", { quantidade: 10 });
    sair();
    b.emitir("GAS_RECEIVED");
    expect(o).toHaveBeenCalledTimes(1);
    expect(o).toHaveBeenCalledWith("GAS_RECEIVED", { quantidade: 10 });
  });
  it("não repete o mesmo acontecimento dentro da janela, mas repete depois", () => {
    let t = 0;
    const b = criarBarramento(() => t);
    const o = vi.fn();
    b.ouvir(o);
    expect(b.emitir("MEDAL_UNLOCKED", { chave: "m1" })).toBe(true);
    expect(b.emitir("MEDAL_UNLOCKED", { chave: "m1" })).toBe(false);
    expect(b.emitir("MEDAL_UNLOCKED", { chave: "m2" })).toBe(true);
    t += JANELA_DE_REPETICAO_MS + 1;
    expect(b.emitir("MEDAL_UNLOCKED", { chave: "m1" })).toBe(true);
    expect(o).toHaveBeenCalledTimes(3);
  });
  it("guarda o evento emitido antes de haver ouvinte (filhos montam antes do pai), mas só por um instante", () => {
    let t = 0;
    const b = criarBarramento(() => t);
    b.emitir("LEVEL_UP");
    const a = vi.fn();
    b.ouvir(a);
    expect(a).toHaveBeenCalledTimes(1);
    b.emitir("GAS_RECEIVED"); // com ouvinte: entrega direto
    expect(a).toHaveBeenCalledTimes(2);
    const b2 = criarBarramento(() => t);
    b2.emitir("LEVEL_UP");
    t += VALIDADE_DA_FILA_MS + 1;
    const c = vi.fn();
    b2.ouvir(c);
    expect(c).not.toHaveBeenCalled();
  });
});
