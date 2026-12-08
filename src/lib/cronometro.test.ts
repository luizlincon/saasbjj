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
  roundsDoCronometro,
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
  it("1 minuto: bipe uma vez ao chegar em 1:00, sem repetir no mesmo segundo", () => {
    expect(somDaTransicao(c, e(239_950), e(240_000))).toBe("minuto"); // 5:00 -> 1:00
    expect(somDaTransicao(c, e(240_000), e(240_400))).toBeNull(); // continua em 1:00
    expect(somDaTransicao(c, e(240_900), e(241_000))).toBeNull(); // 0:59 ainda não é bipe
  });
  it("1 minuto vale também no descanso longo, e luta de 1:00 só tem o apito de início", () => {
    const longo = cfg({ preparoSeg: 0, rodadas: 2, descansoSeg: 120 });
    expect(somDaTransicao(longo, estadoEm(longo, 359_950), estadoEm(longo, 360_000))).toBe("minuto"); // descanso de 2:00 chegando em 1:00
    const curta = cfg({ preparoSeg: 0, rodadas: 1, rodadaSeg: 60 });
    expect(somDaTransicao(curta, null, estadoEm(curta, 0))).toBe("inicio");
    expect(somDaTransicao(curta, estadoEm(curta, 0), estadoEm(curta, 100))).toBeNull();
  });
  it("contagem regressiva: bipe a cada segundo de 10 a 1, os 3 últimos mais agudos", () => {
    const sons: Array<string | null> = [];
    for (let s = 10; s >= 1; s--) {
      // entra no segundo `s` (restante exibido) vindo do segundo `s + 1`
      sons.push(somDaTransicao(c, e(300_000 - (s + 1) * 1000 + 50), e(300_000 - s * 1000)));
    }
    expect(sons).toEqual(["tick", "tick", "tick", "tick", "tick", "tick", "tick", "ultimos", "ultimos", "ultimos"]);
  });
  it("com o aviso padrão de 10 s não há bipe duplo: só a contagem", () => {
    expect(somDaTransicao(c, e(289_950), e(290_000))).toBe("tick"); // 10 s
  });
  it("aviso duplo só quando configurado acima de 10 s (e a luta aceita), no cruzamento", () => {
    const c30 = cfg({ preparoSeg: 0, rodadas: 1, avisoFinalSeg: 30 });
    expect(somDaTransicao(c30, estadoEm(c30, 269_950), estadoEm(c30, 270_000))).toBe("aviso");
    // segundo pulado (aba em segundo plano): 31 -> 29 ainda dispara o aviso uma vez
    expect(somDaTransicao(c30, estadoEm(c30, 268_900), estadoEm(c30, 270_200))).toBe("aviso");
    expect(somDaTransicao(c30, estadoEm(c30, 270_000), estadoEm(c30, 270_300))).toBeNull();
  });
  it("aba em segundo plano: pulou o segundo exato de 1:00 e ainda assim bipa uma vez", () => {
    expect(somDaTransicao(c, e(238_900), e(240_300))).toBe("minuto"); // 62 -> 60
    expect(somDaTransicao(c, e(238_900), e(241_300))).toBe("minuto"); // 62 -> 59: o segundo exato foi pulado, bipa uma vez (atrasado) em vez de calar
    expect(somDaTransicao(c, e(241_300), e(242_300))).toBeNull(); // e não repete depois
  });
  it("pausar/continuar no mesmo segundo nunca bipa de novo, e zerado/fim não bipa tick", () => {
    expect(somDaTransicao(c, e(295_000), e(295_000))).toBeNull();
    expect(somDaTransicao(c, e(299_950), e(299_990))).toBeNull(); // ainda 1 s, mesmo segundo
  });
  it("preparo termina em luta = início; contagem do preparo faz bipe", () => {
    const c2 = cfg();
    expect(somDaTransicao(c2, estadoEm(c2, 9_950), estadoEm(c2, 10_000))).toBe("inicio");
    expect(somDaTransicao(c2, estadoEm(c2, 6_950), estadoEm(c2, 7_000))).toBe("ultimos");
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

describe("roundsDoCronometro", () => {
  const c: ConfigCronometro = { preparoSeg: 10, rodadaSeg: 300, descansoSeg: 60, rodadas: 3, avisoFinalSeg: 10 };
  const em = (seg: number) => roundsDoCronometro(c, estadoEm(c, seg * 1000));
  it("preparo: nenhum round feito, o primeiro é o próximo, faltam todos", () => {
    expect(em(0)).toEqual({ total: 3, atual: 1, faltam: 3, feitos: 0 });
  });
  it("luta: o round em andamento conta como faltando", () => {
    expect(em(10)).toEqual({ total: 3, atual: 1, faltam: 3, feitos: 0 });
    expect(em(10 + 300 + 60)).toEqual({ total: 3, atual: 2, faltam: 2, feitos: 1 });
    expect(em(10 + 2 * 360)).toEqual({ total: 3, atual: 3, faltam: 1, feitos: 2 });
  });
  it("descanso: o próximo round é o seguinte e só faltam os que vêm", () => {
    expect(em(10 + 300 + 5)).toEqual({ total: 3, atual: 2, faltam: 2, feitos: 1 });
  });
  it("acabou: zero faltando", () => {
    expect(roundsDoCronometro(c, estadoEm(c, 99 * 3600 * 1000))).toEqual({ total: 3, atual: 0, faltam: 0, feitos: 3 });
  });
  it("luta única sem preparo", () => {
    const u: ConfigCronometro = { ...c, preparoSeg: 0, rodadas: 1 };
    expect(roundsDoCronometro(u, estadoEm(u, 1000))).toEqual({ total: 1, atual: 1, faltam: 1, feitos: 0 });
  });
});