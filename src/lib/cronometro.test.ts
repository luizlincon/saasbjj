import { describe, expect, it } from "vitest";
import {
  ajustarPlacar,
  CONFIG_PADRAO,
  duracaoTotalMs,
  estadoEm,
  fasesDe,
  formatarTempo,
  lerConfig,
  lider,
  PLACAR_VAZIO,
  PRESETS,
  resumoDaConfig,
  somDaTransicao,
  type ConfigCronometro,
} from "./cronometro";

const cfg = (o: Partial<ConfigCronometro> = {}): ConfigCronometro => ({ preparoSeg: 10, rodadaSeg: 300, descansoSeg: 60, rodadas: 3, avisoFinalSeg: 10, ...o });

describe("fases", () => {
  it("preparo, luta, descanso... sem descanso depois da última", () => {
    expect(fasesDe(cfg()).map((f) => f.tipo)).toEqual(["preparo", "luta", "descanso", "luta", "descanso", "luta"]);
    expect(fasesDe(cfg({ preparoSeg: 0, descansoSeg: 0, rodadas: 2 })).map((f) => f.tipo)).toEqual(["luta", "luta"]);
  });
  it("duração total", () => {
    expect(duracaoTotalMs(cfg())).toBe((10 + 300 + 60 + 300 + 60 + 300) * 1000);
  });
});

describe("estadoEm", () => {
  it("no início está no preparo; depois entra na luta 1", () => {
    expect(estadoEm(cfg(), 0).fase?.tipo).toBe("preparo");
    const e = estadoEm(cfg(), 10_000);
    expect(e.fase).toMatchObject({ tipo: "luta", rodada: 1 });
    expect(e.restanteSeg).toBe(300);
  });
  it("mostra o segundo restante arredondado para cima", () => {
    const e = estadoEm(cfg({ preparoSeg: 0 }), 299_100);
    expect(e.restanteSeg).toBe(1);
  });
  it("descanso e segunda rodada", () => {
    expect(estadoEm(cfg(), 10_000 + 300_000).fase).toMatchObject({ tipo: "descanso", rodada: 1 });
    expect(estadoEm(cfg(), 10_000 + 360_000).fase).toMatchObject({ tipo: "luta", rodada: 2 });
  });
  it("terminou depois do total e tempo negativo vira zero", () => {
    expect(estadoEm(cfg(), duracaoTotalMs(cfg())).terminou).toBe(true);
    expect(estadoEm(cfg(), -50).indice).toBe(0);
  });
});

describe("config", () => {
  it("valida o que vem de fora", () => {
    expect(lerConfig(null)).toEqual(CONFIG_PADRAO);
    expect(lerConfig({ rodadaSeg: 99999, rodadas: 0, descansoSeg: -5, preparoSeg: "abc" })).toMatchObject({ rodadaSeg: 5999, rodadas: 1, descansoSeg: 0, preparoSeg: CONFIG_PADRAO.preparoSeg });
    expect(lerConfig({ rodadaSeg: 7.6 }).rodadaSeg).toBe(8);
  });
  it("presets são válidos", () => {
    for (const pr of PRESETS) expect(lerConfig(pr.config)).toEqual(pr.config);
    expect(PRESETS.find((x) => x.id === "preta")!.config.rodadaSeg).toBe(600);
  });
  it("formatação", () => {
    expect(formatarTempo(300)).toBe("5:00");
    expect(formatarTempo(7)).toBe("0:07");
    expect(formatarTempo(3900)).toBe("1:05:00");
    expect(formatarTempo(-3)).toBe("0:00");
    expect(resumoDaConfig(cfg({ rodadas: 1 }))).toBe("1 luta de 5:00");
    expect(resumoDaConfig(cfg())).toBe("3 × 5:00 · descanso 1:00");
  });
});

describe("sons", () => {
  const c = cfg({ preparoSeg: 0, rodadas: 2 });
  const e = (ms: number) => estadoEm(c, ms);
  it("luta começando = início; luta acabando = fim; fim total = fim", () => {
    expect(somDaTransicao(c, null, e(0))).toBe("inicio");
    expect(somDaTransicao(c, e(299_950), e(300_000))).toBe("fim");
    expect(somDaTransicao(c, e(359_950), e(360_000))).toBe("inicio");
    expect(somDaTransicao(c, e(659_950), e(660_000))).toBe("fim");
  });
  it("bipes nos 3 últimos segundos e aviso no tempo configurado", () => {
    expect(somDaTransicao(c, e(296_950), e(297_000))).toBe("tick"); // 3 s
    expect(somDaTransicao(c, e(298_950), e(299_000))).toBe("tick"); // 1 s
    expect(somDaTransicao(c, e(289_950), e(290_000))).toBe("aviso"); // 10 s
    expect(somDaTransicao(c, e(100_000), e(100_100))).toBeNull();
  });
  it("preparo termina em luta = início; contagem do preparo faz bipe", () => {
    const c2 = cfg();
    expect(somDaTransicao(c2, estadoEm(c2, 9_950), estadoEm(c2, 10_000))).toBe("inicio");
    expect(somDaTransicao(c2, estadoEm(c2, 6_950), estadoEm(c2, 7_000))).toBe("tick");
  });
});

describe("placar", () => {
  it("soma sem passar de 99 nem ficar negativo; devolve o mesmo objeto se nada mudou", () => {
    const [a] = PLACAR_VAZIO();
    expect(ajustarPlacar(a, "pontos", 2).pontos).toBe(2);
    expect(ajustarPlacar(a, "pontos", -2)).toBe(a);
    expect(ajustarPlacar({ ...a, pontos: 98 }, "pontos", 4).pontos).toBe(99);
  });
  it("líder: pontos, depois vantagens, depois menos punições", () => {
    const [a, b] = PLACAR_VAZIO();
    expect(lider(a, b)).toBeNull();
    expect(lider({ ...a, pontos: 2 }, b)).toBe(0);
    expect(lider(a, { ...b, vantagens: 1 })).toBe(1);
    expect(lider({ ...a, punicoes: 1 }, b)).toBe(1);
  });
});
