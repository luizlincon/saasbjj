import { describe, expect, it } from "vitest";
import { consultarCupom, liberarCupom, reservarCupom } from "./cupom.server";

/** Banco falso mínimo: tabelas por nome e rpc controlável. */
function banco(opts: { cupom?: Record<string, unknown> | null; uso?: unknown; insereErro?: { code: string } | null; rpc?: boolean }) {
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
      if (t === "cupom_usos") return cadeia(t, { data: opts.uso ?? { id: "uso1" }, error: opts.insereErro ?? null });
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
