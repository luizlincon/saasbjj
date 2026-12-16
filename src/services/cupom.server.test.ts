import { describe, expect, it } from "vitest";
import { consultarCupom, consultarCupomMeses, liberarCupom, reservarCupom } from "./cupom.server";

/** Banco falso mínimo: tabelas por nome e rpc controlável. */
function banco(opts: { cupom?: Record<string, unknown> | null; uso?: unknown | false; insereErro?: { code: string } | null; rpc?: boolean }) {
  const chamadas: Array<{ t: string; m: string; a: unknown[] }> = [];
  const cadeia = (t: string, resp: { data?: unknown; error?: unknown }) => {
    const c: any = new Proxy({}, {
      get(_x, p: string) {
        if (p === "then") return (ok: (v: unknown) => void) => ok({ data: resp.data ?? null, error: resp.error ?? null });
        return (...a: unknown[]) => (chamadas.push({ t, m: p, a }), c);
      },
    });
    return c;
  };
  const cliente = {
    from: (t: string) => {
      if (t === "cupons") return cadeia(t, { data: opts.cupom ?? null });
      if (t === "cupom_usos") return cadeia(t, { data: opts.uso === false ? null : (opts.uso ?? { id: "uso1" }), error: opts.insereErro ?? null });
      return cadeia(t, {});
    },
    rpc: async (nome: string, args: unknown) => (chamadas.push({ t: "rpc", m: nome, a: [args] }), { data: opts.rpc ?? true, error: null }),
  };
  return { cliente, chamadas };
}

const CUPOM = { id: "c1", codigo: "BEMVINDO10", tipo: "percentual", valor: 10, ativo: true, validade_ate: null, limite_usos: null, usos: 0 };
const base = { codigo: " bemvindo10 ", mensalidade: 130, taxa: 0, hoje: "2026-11-10" };

describe("consultarCupom", () => {
  it("calcula o desconto da 1ª mensalidade", async () => {
    const { cliente } = banco({ cupom: CUPOM, uso: null });
    expect(await consultarCupom(cliente, base)).toMatchObject({ ok: true, desconto: 13, total: 117, descricao: "10% de desconto na 1ª mensalidade" });
  });
  it("código desconhecido ou malformado: mesma mensagem genérica", async () => {
    expect(await consultarCupom(banco({ cupom: null }).cliente, base)).toEqual({ ok: false, erro: "Cupom não encontrado." });
    expect(await consultarCupom(banco({}).cliente, { ...base, codigo: "x" })).toEqual({ ok: false, erro: "Cupom inválido." });
  });
  it.each([
    [{ ativo: false }, /ativo/],
    [{ validade_ate: "2026-11-01" }, /venceu/],
    [{ limite_usos: 3, usos: 3 }, /esgotou/],
  ])("recusa %j", async (troca, msg) => {
    const r = await consultarCupom(banco({ cupom: { ...CUPOM, ...troca } }).cliente, base);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(msg);
  });
  it("CPF que já usou: recusa", async () => {
    const r = await consultarCupom(banco({ cupom: CUPOM, uso: { id: "u" } }).cliente, { ...base, cpf: "529.982.247-25" });
    expect(r).toEqual({ ok: false, erro: "Este cupom já foi usado neste CPF." });
  });
});

describe("reservarCupom / liberarCupom", () => {
  it("reserva: registra o uso por CPF (só dígitos) e tira a vaga", async () => {
    const { cliente, chamadas } = banco({});
    const r = await reservarCupom(cliente, { cupomId: "c1", cpf: "529.982.247-25", valorDesconto: 13 });
    expect(r).toEqual({ ok: true, usoId: "uso1" });
    expect(chamadas.find((c) => c.m === "insert")?.a[0]).toMatchObject({ cupom_id: "c1", cpf: "52998224725", valor_desconto: 13 });
    expect(chamadas.find((c) => c.t === "rpc")?.m).toBe("reservar_cupom");
  });
  it("mesmo CPF duas vezes: o banco recusa (único) e nada é reservado", async () => {
    const { cliente, chamadas } = banco({ insereErro: { code: "23505" } });
    expect(await reservarCupom(cliente, { cupomId: "c1", cpf: "52998224725", valorDesconto: 13 })).toEqual({ ok: false, erro: "Este cupom já foi usado neste CPF." });
    expect(chamadas.some((c) => c.t === "rpc")).toBe(false);
  });
  it("esgotou na corrida: apaga o uso e recusa", async () => {
    const { cliente, chamadas } = banco({ rpc: false });
    expect(await reservarCupom(cliente, { cupomId: "c1", cpf: "52998224725", valorDesconto: 13 })).toEqual({ ok: false, erro: "Este cupom não está mais disponível." });
    expect(chamadas.some((c) => c.t === "cupom_usos" && c.m === "delete")).toBe(true);
  });
  it("liberar devolve a vaga e apaga o uso", async () => {
    const { cliente, chamadas } = banco({});
    await liberarCupom(cliente, { cupomId: "c1", usoId: "uso1" });
    expect(chamadas.some((c) => c.m === "delete")).toBe(true);
    expect(chamadas.find((c) => c.t === "rpc")?.m).toBe("devolver_cupom");
  });
});

describe("cupom de meses pagos (só cadastro interno)", () => {
  const SIX = { id: "c6", codigo: "SIXPROGRESSIVE", tipo: "meses_pagos", valor: 6, ativo: true, validade_ate: null, limite_usos: 1, usos: 0 };
  const args = { codigo: " sixprogressive ", hoje: "2026-12-14", cpf: "032.158.161-05" };

  it("na matrícula pública ele não existe", async () => {
    const r = await consultarCupom(banco({ cupom: SIX, uso: false }).cliente, { ...base, codigo: "sixprogressive" });
    expect(r).toEqual({ ok: false, erro: "Cupom não encontrado." });
  });
  it("no cadastro interno devolve os 6 meses", async () => {
    expect(await consultarCupomMeses(banco({ cupom: SIX, uso: false }).cliente, args)).toEqual({ ok: true, cupomId: "c6", codigo: "SIXPROGRESSIVE", meses: 6, maxPorCpf: 1 });
  });
  it("cupom de desconto comum não serve como meses pagos", async () => {
    expect(await consultarCupomMeses(banco({ cupom: CUPOM, uso: false }).cliente, args)).toEqual({ ok: false, erro: "Cupom não encontrado." });
  });
  it("recusa esgotado, inativo, CPF repetido e CPF ausente", async () => {
    expect(await consultarCupomMeses(banco({ cupom: { ...SIX, usos: 1 }, uso: false }).cliente, args)).toMatchObject({ ok: false, erro: expect.stringMatching(/esgotou/) });
    expect(await consultarCupomMeses(banco({ cupom: { ...SIX, ativo: false }, uso: false }).cliente, args)).toMatchObject({ ok: false });
    expect(await consultarCupomMeses(banco({ cupom: SIX }).cliente, args)).toEqual({ ok: false, erro: "Este cupom já foi usado neste CPF." });
    expect(await consultarCupomMeses(banco({ cupom: SIX, uso: false }).cliente, { ...args, cpf: "" })).toMatchObject({ ok: false });
  });
  it("recusa número de meses inválido no banco", async () => {
    expect(await consultarCupomMeses(banco({ cupom: { ...SIX, valor: 13 }, uso: false }).cliente, args)).toMatchObject({ ok: false });
  });
});

describe("vários usos por CPF (mãe com 2 filhos)", () => {
  /** Banco falso para `cupom_usos` com os usos já gravados e a sequência de respostas dos INSERTs. */
  function bancoUsos(opts: { cupom: Record<string, unknown>; usosDoCpf: number; inserts?: Array<{ error?: { code: string } }> }) {
    const gravados: Array<Record<string, unknown>> = [];
    const fila = [...(opts.inserts ?? [])];
    let ultimo: "select" | "insert" = "select";
    const cadeia = (t: string): any =>
      new Proxy({}, {
        get(_x, p: string) {
          if (p === "insert") return (linha: Record<string, unknown>) => ((ultimo = "insert"), gravados.push(linha), cadeia(t));
          if (p === "then") {
            return (ok: (v: unknown) => void) => {
              if (t === "cupons") return ok({ data: opts.cupom, error: null });
              if (ultimo === "insert") {
                const r = fila.shift() ?? {};
                return ok({ data: r.error ? null : { id: "uso-novo" }, error: r.error ?? null });
              }
              return ok({ data: Array.from({ length: opts.usosDoCpf }, (_v, i) => ({ id: `u${i}` })), error: null });
            };
          }
          return () => cadeia(t);
        },
      });
    return { cliente: { from: (t: string) => cadeia(t), rpc: async () => ({ data: true, error: null }) }, gravados };
  }
  const base2 = { codigo: "bemvindo10", mensalidade: 130, taxa: 0, hoje: "2026-11-10", cpf: "529.982.247-25" };

  it("sem a coluna (padrão 1): 1 uso basta para recusar, como sempre", async () => {
    const r = await consultarCupom(bancoUsos({ cupom: CUPOM, usosDoCpf: 1 }).cliente, base2);
    expect(r).toEqual({ ok: false, erro: "Este cupom já foi usado neste CPF." });
  });
  it("limite 2: o 1º uso passa, o 2º passa e o 3º é recusado com a mensagem do limite", async () => {
    const cupom = { ...CUPOM, max_usos_por_cpf: 2 };
    expect(await consultarCupom(bancoUsos({ cupom, usosDoCpf: 0 }).cliente, base2)).toMatchObject({ ok: true, maxPorCpf: 2 });
    expect(await consultarCupom(bancoUsos({ cupom, usosDoCpf: 1 }).cliente, base2)).toMatchObject({ ok: true, maxPorCpf: 2 });
    expect(await consultarCupom(bancoUsos({ cupom, usosDoCpf: 2 }).cliente, base2)).toEqual({ ok: false, erro: "Este CPF já usou este cupom 2 vezes (o limite)." });
  });
  it("valor inválido na coluna (0, 99, texto) vale 1: o mais restrito", async () => {
    for (const ruim of [0, 99, "x", null, -1]) {
      const r = await consultarCupom(bancoUsos({ cupom: { ...CUPOM, max_usos_por_cpf: ruim }, usosDoCpf: 1 }).cliente, base2);
      expect(r).toMatchObject({ ok: false });
    }
  });
  it("meses pagos com limite 2: o 2º filho da mesma mãe passa, o 3º não", async () => {
    const six = { id: "c6", codigo: "SIXPROGRESSIVE", tipo: "meses_pagos", valor: 6, ativo: true, validade_ate: null, limite_usos: 2, usos: 1, max_usos_por_cpf: 2 };
    const args = { codigo: "sixprogressive", hoje: "2026-12-15", cpf: "03215816105" };
    expect(await consultarCupomMeses(bancoUsos({ cupom: six, usosDoCpf: 1 }).cliente, args)).toMatchObject({ ok: true, maxPorCpf: 2 });
    expect(await consultarCupomMeses(bancoUsos({ cupom: { ...six, usos: 2 }, usosDoCpf: 2 }).cliente, args)).toMatchObject({ ok: false });
  });
  it("reservar com limite 1: grava SEM uso_numero (caminho antigo, funciona antes da migration)", async () => {
    const { cliente, gravados } = bancoUsos({ cupom: CUPOM, usosDoCpf: 0 });
    expect(await reservarCupom(cliente, { cupomId: "c1", cpf: "52998224725", valorDesconto: 13 })).toEqual({ ok: true, usoId: "uso-novo" });
    expect(gravados).toHaveLength(1);
    expect(gravados[0]).not.toHaveProperty("uso_numero");
  });
  it("reservar com limite 2: o 1º número já existe, então o 2º filho grava o uso nº 2", async () => {
    const { cliente, gravados } = bancoUsos({ cupom: CUPOM, usosDoCpf: 1, inserts: [{ error: { code: "23505" } }, {}] });
    expect(await reservarCupom(cliente, { cupomId: "c1", cpf: "52998224725", valorDesconto: 0, maxPorCpf: 2 })).toEqual({ ok: true, usoId: "uso-novo" });
    expect(gravados.map((g) => g["uso_numero"])).toEqual([undefined, 2]);
  });
  it("reservar com limite 2 e os 2 números ocupados: recusa e não reserva vaga", async () => {
    const { cliente } = bancoUsos({ cupom: CUPOM, usosDoCpf: 2, inserts: [{ error: { code: "23505" } }, { error: { code: "23505" } }] });
    expect(await reservarCupom(cliente, { cupomId: "c1", cpf: "52998224725", valorDesconto: 0, maxPorCpf: 2 })).toEqual({ ok: false, erro: "Este CPF já usou este cupom 2 vezes (o limite)." });
  });
  it("erro de banco que não é duplicidade sobe (não vira 'já usou')", async () => {
    const { cliente } = bancoUsos({ cupom: CUPOM, usosDoCpf: 0, inserts: [{ error: { code: "42703" } }] });
    await expect(reservarCupom(cliente, { cupomId: "c1", cpf: "52998224725", valorDesconto: 0, maxPorCpf: 2 })).rejects.toMatchObject({ code: "42703" });
  });
});
