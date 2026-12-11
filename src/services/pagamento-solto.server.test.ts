import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { avisarPagamentoSolto, candidatosDaBaixa, cobrancasDoMesmoPagador, ehPixSolto, textoDoPagamentoSolto } from "./pagamento-solto.server";

const cobranca = (o: { aluno?: { cust?: string | null; cpf?: string | null }; resp?: { id?: string; cust?: string | null; cpf?: string | null } | null } = {}) => ({
  id: "c1",
  students: {
    id: "s1",
    asaas_customer_id: o.aluno?.cust ?? null,
    cpf: o.aluno?.cpf ?? null,
    guardian_students: o.resp ? [{ guardians: { id: o.resp.id ?? "g1", asaas_customer_id: o.resp.cust ?? null, cpf: o.resp.cpf ?? null } }] : [],
  },
  enrollments: { guardians: null },
});

const asaasCom = (cpfCnpj: string | undefined, name = "Romulo Neri") => ({ buscarCliente: vi.fn(async () => ({ name, cpfCnpj })) });

describe("cobrancasDoMesmoPagador", () => {
  it("pelo código do cliente do Asaas: não precisa consultar CPF", async () => {
    const { cliente } = fakeSupabase({ charges: { data: [cobranca({ resp: { cust: "cus_1" } })] } });
    const asaas = asaasCom("00700700700");
    expect(await cobrancasDoMesmoPagador(cliente, [{ id: "c1" }], "cus_1", asaas)).toEqual([{ id: "c1" }]);
    expect(asaas.buscarCliente).not.toHaveBeenCalled();
  });

  it("sem código no cadastro: acha pelo CPF do responsável e GRAVA o código para a próxima vez", async () => {
    const { cliente, chamadas } = fakeSupabase({ charges: { data: [cobranca({ resp: { id: "g9", cpf: "007.007.007-00" } })] }, guardians: { data: null } });
    const r = await cobrancasDoMesmoPagador(cliente, [{ id: "c1" }], "cus_1", asaasCom("007.007.007-00"));
    expect(r).toEqual([{ id: "c1" }]);
    const up = gravou(chamadas, "guardians", "update")[0]!;
    expect(up.args[0]).toEqual({ asaas_customer_id: "cus_1" });
    expect(chamadas.some((c) => c.tabela === "guardians" && c.metodo === "eq" && c.args[1] === "g9")).toBe(true);
    expect(chamadas.some((c) => c.tabela === "guardians" && c.metodo === "is" && c.args[0] === "asaas_customer_id")).toBe(true);
  });

  it("CPF do próprio aluno adulto também vale", async () => {
    const { cliente, chamadas } = fakeSupabase({ charges: { data: [cobranca({ aluno: { cpf: "12345678901" } })] }, students: { data: null } });
    expect(await cobrancasDoMesmoPagador(cliente, [{ id: "c1" }], "cus_1", asaasCom("12345678901"))).toHaveLength(1);
    expect(gravou(chamadas, "students", "update")).toHaveLength(1);
  });

  it("CPF diferente (outra pessoa pagou): não vincula nem grava nada", async () => {
    const { cliente, chamadas } = fakeSupabase({ charges: { data: [cobranca({ resp: { cpf: "00700700700" } })] } });
    expect(await cobrancasDoMesmoPagador(cliente, [{ id: "c1" }], "cus_1", asaasCom("99999999999"))).toEqual([]);
    expect(gravou(chamadas, "guardians", "update")).toHaveLength(0);
  });

  it("consulta ao Asaas falha, CPF vazio ou cliente ausente: não vincula (baixa manual resolve)", async () => {
    const f = () => fakeSupabase({ charges: { data: [cobranca({ resp: { cpf: "00700700700" } })] } }).cliente;
    const quebrado = { buscarCliente: vi.fn(async () => { throw new Error("rede"); }) };
    expect(await cobrancasDoMesmoPagador(f(), [{ id: "c1" }], "cus_1", quebrado)).toEqual([]);
    expect(await cobrancasDoMesmoPagador(f(), [{ id: "c1" }], "cus_1", asaasCom(undefined))).toEqual([]);
    expect(await cobrancasDoMesmoPagador(f(), [{ id: "c1" }], undefined, asaasCom("00700700700"))).toEqual([]);
    expect(await cobrancasDoMesmoPagador(f(), [], "cus_1", asaasCom("00700700700"))).toEqual([]);
  });

  it("só as cobranças do pagador entram quando há várias candidatas", async () => {
    const outra = { ...cobranca({ resp: { cpf: "11111111111" } }), id: "c2" };
    const { cliente } = fakeSupabase({ charges: { data: [cobranca({ resp: { cpf: "00700700700" } }), outra] }, guardians: { data: null } });
    expect(await cobrancasDoMesmoPagador(cliente, [{ id: "c1" }, { id: "c2" }], "cus_1", asaasCom("00700700700"))).toEqual([{ id: "c1" }]);
  });
});

describe("pagamento solto: aviso ao dono", () => {
  const solto = { id: "pay_0_x", value: 93.75, customer: "cus_1", paymentDate: "2026-12-07", externalReference: null, description: "Cobrança gerada automaticamente a partir de Pix recebido." };

  it("reconhece só o PIX que o Asaas converteu sozinho", () => {
    expect(ehPixSolto(solto)).toBe(true);
    expect(ehPixSolto({ ...solto, externalReference: "loja:1" })).toBe(false);
    expect(ehPixSolto({ ...solto, description: "Atendimento de outro projeto" })).toBe(false);
    expect(ehPixSolto(null)).toBe(false);
  });

  it("avisa com nome, valor e data, uma chave por pagamento", async () => {
    const avisar = vi.fn(async (_t: string, _c: string) => {});
    expect(await avisarPagamentoSolto(solto, { asaas: asaasCom("1", "Romulo Neri dos Santos"), avisar })).toBe(true);
    expect(avisar.mock.calls[0]![0]).toContain("Romulo Neri dos Santos");
    expect(avisar.mock.calls[0]![0]).toContain("07/12/2026");
    expect(avisar.mock.calls[0]![0]).toMatch(/93,75/);
    expect(avisar.mock.calls[0]![1]).toBe("solto:pay_0_x");
  });

  it("não avisa pagamento de outro projeto, sem canal, e nunca lança", async () => {
    const avisar = vi.fn(async () => {});
    expect(await avisarPagamentoSolto({ ...solto, description: "Atendimento" }, { asaas: asaasCom("1"), avisar })).toBe(false);
    expect(await avisarPagamentoSolto(solto, { asaas: asaasCom("1"), avisar: null })).toBe(false);
    expect(avisar).not.toHaveBeenCalled();
    const quebrado = vi.fn(async () => { throw new Error("whatsapp fora"); });
    expect(await avisarPagamentoSolto(solto, { asaas: { buscarCliente: async () => { throw new Error("x"); } }, avisar: quebrado })).toBe(false);
  });

  it("o texto manda dar baixa manual e lista quem tem mensalidade desse valor", () => {
    expect(textoDoPagamentoSolto({ nome: "Ana", valor: 100, data: null })).toMatch(/Nenhuma mensalidade em aberto tem exatamente esse valor/);
    const t = textoDoPagamentoSolto({ nome: "Ana", valor: 100, data: null, candidatos: [{ aluno: "João Neri", vencimento: "2026-12-10" }] });
    expect(t).toMatch(/baixa manual/);
    expect(t).toContain("• João Neri (venc. 10/12)");
    const muitos = Array.from({ length: 8 }, (_, i) => ({ aluno: `A${i}`, vencimento: "2026-12-10" }));
    expect(textoDoPagamentoSolto({ nome: "Ana", valor: 100, data: null, candidatos: muitos })).toContain("… e mais 3.");
  });

  it("candidatos: um por aluno (a parcela mais antiga) e só do valor exato", async () => {
    const { cliente, chamadas } = fakeSupabase({
      charges: { data: [{ due_date: "2026-12-10", students: { full_name: "João" } }, { due_date: "2027-01-10", students: { full_name: "João" } }, { due_date: "2026-12-15", students: { full_name: "Maria" } }, { due_date: "2026-12-16", students: null }] },
    });
    expect(await candidatosDaBaixa(cliente, 93.75)).toEqual([{ aluno: "João", vencimento: "2026-12-10" }, { aluno: "Maria", vencimento: "2026-12-15" }]);
    expect(chamadas.some((c) => c.tabela === "charges" && c.metodo === "eq" && c.args[0] === "amount" && c.args[1] === 93.75)).toBe(true);
  });

  it("o aviso leva as sugestões; falha ao buscá-las não impede o aviso", async () => {
    const avisar = vi.fn(async (_t: string, _c: string) => {});
    await avisarPagamentoSolto(solto, { asaas: asaasCom("1"), avisar, candidatos: async () => [{ aluno: "João Neri", vencimento: "2026-12-10" }] });
    expect(avisar.mock.calls[0]![0]).toContain("João Neri");
    const avisar2 = vi.fn(async (_t: string, _c: string) => {});
    expect(await avisarPagamentoSolto(solto, { asaas: asaasCom("1"), avisar: avisar2, candidatos: async () => { throw new Error("db"); } })).toBe(true);
  });
});
