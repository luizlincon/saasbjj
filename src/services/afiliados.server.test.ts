import { beforeEach as antesDeCada } from "vitest";
import { definirAcademiaParaTeste } from "@/lib/tenant.server";
import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Tabelas } from "@/test/mem-supabase";
import { fakeSupabase } from "@/test/fake-supabase";
import { cancelarComissaoDaCobranca, cancelarIndicacao, criarAfiliado, liberarComissaoDaCobranca, listarAfiliados, pagarComissoes, registrarIndicacao, registrarIndicacaoSemFalhar } from "./afiliados.server";

antesDeCada(() => definirAcademiaParaTeste("a0000000-0000-0000-0000-000000000001"));

const AFILIADO = { id: "af1", nome: "Maria", cpf: "52998224725", telefone: "61988887777", codigo: "MARIA1", percentual: 10, ativo: true };

const banco = (sobre: Tabelas = {}): Tabelas => ({
  afiliados: [{ ...AFILIADO }],
  afiliado_indicacoes: [],
  enrollments: [{ id: "e1", student_id: "s1", signup_fee: 80 }],
  charges: [],
  students: [],
  ...sobre,
});
const mem = (bd: Tabelas) =>
  memSupabase(bd, {
    unico: { afiliado_indicacoes: [["student_id"]], afiliados: [["codigo"], ["cpf"]] },
    // defaults do banco que o Postgres aplicaria
    aoInserir: (tabela, linha) => {
      if (tabela === "afiliado_indicacoes") linha["status"] ??= "aguardando";
      if (tabela === "afiliados") linha["percentual"] ??= 10;
    },
  }).cliente as never;

const ENTRADA = { codigo: "maria1", studentId: "s1", enrollmentId: "e1", chargeId: "c1", cpfs: ["39053344705"], telefones: ["61977776666"] };

describe("registrarIndicacao", () => {
  it("pessoa nova por link válido: grava aguardando com o percentual da época", async () => {
    const bd = banco();
    const r = await registrarIndicacao(mem(bd), ENTRADA);
    expect(r.registrada).toBe(true);
    expect(bd["afiliado_indicacoes"]![0]).toMatchObject({ afiliado_id: "af1", student_id: "s1", enrollment_id: "e1", charge_id: "c1", status: "aguardando", percentual: 10 });
  });
  it("código inexistente, inválido ou de afiliado pausado: ignora", async () => {
    expect(await registrarIndicacao(mem(banco()), { ...ENTRADA, codigo: "ZZZZZZ" })).toEqual({ registrada: false, motivo: "codigo_invalido" });
    expect(await registrarIndicacao(mem(banco()), { ...ENTRADA, codigo: "x" })).toEqual({ registrada: false, motivo: "codigo_invalido" });
    expect(await registrarIndicacao(mem(banco({ afiliados: [{ ...AFILIADO, ativo: false }] })), ENTRADA)).toEqual({ registrada: false, motivo: "codigo_invalido" });
  });
  it("auto-indicação (CPF ou telefone do afiliado no aluno ou no responsável) não vale", async () => {
    expect(await registrarIndicacao(mem(banco()), { ...ENTRADA, cpfs: [null, "529.982.247-25"] })).toEqual({ registrada: false, motivo: "auto_indicacao" });
    expect(await registrarIndicacao(mem(banco()), { ...ENTRADA, telefones: ["(61) 98888-7777"] })).toEqual({ registrada: false, motivo: "auto_indicacao" });
  });
  it("aluno que já tinha outra matrícula não é pessoa nova", async () => {
    const bd = banco({ enrollments: [{ id: "e1", student_id: "s1" }, { id: "e0", student_id: "s1" }] });
    expect(await registrarIndicacao(mem(bd), ENTRADA)).toEqual({ registrada: false, motivo: "aluno_ja_cadastrado" });
    expect(bd["afiliado_indicacoes"]).toHaveLength(0);
  });
  it("o mesmo aluno nunca é indicado duas vezes (nem por outro afiliado)", async () => {
    const bd = banco({ afiliados: [{ ...AFILIADO }, { ...AFILIADO, id: "af2", cpf: "11144477735", codigo: "OUTRO1" }] });
    expect((await registrarIndicacao(mem(bd), ENTRADA)).registrada).toBe(true);
    expect(await registrarIndicacao(mem(bd), { ...ENTRADA, codigo: "OUTRO1" })).toEqual({ registrada: false, motivo: "ja_indicado" });
    expect(bd["afiliado_indicacoes"]).toHaveLength(1);
  });
  it("a versão do checkout nunca lança: tabela ausente ou erro de banco viram silêncio/log", async () => {
    const f = fakeSupabase({ afiliados: { error: { code: "PGRST205" } } });
    await expect(registrarIndicacaoSemFalhar(f.cliente, ENTRADA)).resolves.toBeUndefined();
    const g = fakeSupabase({ afiliados: { error: { code: "XX000", message: "boom" } } });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(registrarIndicacaoSemFalhar(g.cliente, ENTRADA)).resolves.toBeUndefined();
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("liberarComissaoDaCobranca", () => {
  const indicacao = (sobre = {}) => ({ id: "i1", afiliado_id: "af1", student_id: "s1", enrollment_id: "e1", charge_id: "c1", status: "aguardando", percentual: 10, ...sobre });
  const cobranca = (sobre = {}) => ({ id: "c1", status: "pago", amount: 230, description: "Matrícula + Primeira Mensalidade (Plano)", product_id: null, enrollment_id: "e1", ...sobre });

  it("1ª cobrança paga: 10% da mensalidade (sem a taxa), uma única vez", async () => {
    const bd = banco({ afiliado_indicacoes: [indicacao()], charges: [cobranca()] });
    const cliente = mem(bd);
    expect(await liberarComissaoDaCobranca(cliente, "c1")).toEqual({ liberada: true, valor: 15 });
    expect(bd["afiliado_indicacoes"]![0]).toMatchObject({ status: "liberada", base: 150, valor_comissao: 15, charge_liberadora_id: "c1" });
    // webhook repetido / pagamento manual depois: nada muda, nada duplica
    expect(await liberarComissaoDaCobranca(cliente, "c1")).toEqual({ liberada: false });
    expect(bd["afiliado_indicacoes"]![0]!["valor_comissao"]).toBe(15);
  });
  it("cobrança ainda não paga, de produto ou sem indicação: nada", async () => {
    expect(await liberarComissaoDaCobranca(mem(banco({ afiliado_indicacoes: [indicacao()], charges: [cobranca({ status: "pendente" })] })), "c1")).toEqual({ liberada: false });
    expect(await liberarComissaoDaCobranca(mem(banco({ afiliado_indicacoes: [indicacao()], charges: [cobranca({ product_id: "p1" })] })), "c1")).toEqual({ liberada: false });
    expect(await liberarComissaoDaCobranca(mem(banco({ charges: [cobranca()] })), "c1")).toEqual({ liberada: false });
  });
  it("matrícula que começou só com a taxa: espera a 1ª mensalidade e aí paga 10% do valor inteiro", async () => {
    const bd = banco({
      afiliado_indicacoes: [indicacao()],
      charges: [cobranca({ amount: 80, description: "Taxa de matrícula FlowFight Academy - Plano" }), cobranca({ id: "c2", amount: 150, description: "Mensalidade" })],
    });
    const cliente = mem(bd);
    expect(await liberarComissaoDaCobranca(cliente, "c1")).toEqual({ liberada: false });
    expect(bd["afiliado_indicacoes"]![0]!["status"]).toBe("aguardando");
    expect(await liberarComissaoDaCobranca(cliente, "c2")).toEqual({ liberada: true, valor: 15 });
  });
  it("indicação já cancelada ou paga não reabre", async () => {
    for (const status of ["cancelada", "paga", "liberada"]) {
      const bd = banco({ afiliado_indicacoes: [indicacao({ status, valor_comissao: 1 })], charges: [cobranca()] });
      expect(await liberarComissaoDaCobranca(mem(bd), "c1")).toEqual({ liberada: false });
      expect(bd["afiliado_indicacoes"]![0]!["status"]).toBe(status);
    }
  });
});

describe("cancelarComissaoDaCobranca (estorno)", () => {
  it("liberada vira cancelada; paga vira revisar (dinheiro já saiu); outras não mudam", async () => {
    const bd = banco({
      afiliado_indicacoes: [
        { id: "i1", status: "liberada", charge_liberadora_id: "c1" },
        { id: "i2", status: "paga", charge_liberadora_id: "c1" },
        { id: "i3", status: "aguardando", charge_liberadora_id: null },
        { id: "i4", status: "liberada", charge_liberadora_id: "outra" },
      ],
    });
    await cancelarComissaoDaCobranca(mem(bd), "c1");
    expect(bd["afiliado_indicacoes"]!.map((i) => i["status"])).toEqual(["cancelada", "revisar", "aguardando", "liberada"]);
  });
});

describe("administração", () => {
  it("cria o afiliado com código gerado e recusa CPF repetido e dados ruins", async () => {
    const bd: Tabelas = { afiliados: [] };
    const cliente = mem(bd);
    const r = await criarAfiliado(cliente, { nome: "João Silva", cpf: "529.982.247-25", telefone: "(61) 98888-7777", pixTipo: "EMAIL", pixChave: "j@x.com" }, "u1");
    expect(r.codigo).toMatch(/^[A-Z0-9]{6}$/);
    expect(bd["afiliados"]![0]).toMatchObject({ nome: "João Silva", cpf: "52998224725", telefone: "61988887777", percentual: 10, pix_tipo: "EMAIL", created_by: "u1" });
    await expect(criarAfiliado(cliente, { nome: "Outro", cpf: "52998224725" }, "u1")).rejects.toThrow(/CPF/);
    await expect(criarAfiliado(cliente, { nome: "X", cpf: "123" }, null)).rejects.toThrow();
    await expect(criarAfiliado(cliente, { nome: "Fulano", cpf: "39053344705", pixChave: "invalido", pixTipo: "EMAIL" }, null)).rejects.toThrow(/E-mail/);
    await expect(criarAfiliado(cliente, { nome: "Fulano", cpf: "39053344705", percentual: 120 }, null)).rejects.toThrow(/percentual/);
  });
  it("código escolhido repetido é recusado; código gerado que colide sorteia outro", async () => {
    const bd: Tabelas = { afiliados: [{ id: "a", cpf: "11144477735", codigo: "ABCDEF" }] };
    const cliente = mem(bd);
    await expect(criarAfiliado(cliente, { nome: "Fulano", cpf: "39053344705", codigo: "abcdef" }, null)).rejects.toThrow(/código/);
    const valores = [0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]; // 1º sorteio = AAAAAA? colide só se existir; força a colisão abaixo
    let i = 0;
    const r = await criarAfiliado(mem({ afiliados: [{ id: "a", cpf: "11144477735", codigo: "AAAAAA" }] }), { nome: "Fulano", cpf: "39053344705" }, null, () => valores[i++ % valores.length]!);
    expect(r.codigo).not.toBe("AAAAAA");
  });
  it("lista com o resumo de cada afiliado", async () => {
    const bd = banco({ afiliado_indicacoes: [{ afiliado_id: "af1", status: "liberada", valor_comissao: 15 }, { afiliado_id: "af1", status: "paga", valor_comissao: 10 }, { afiliado_id: "af1", status: "aguardando", valor_comissao: null }] });
    const r = await listarAfiliados(mem(bd));
    expect(r.disponivel).toBe(true);
    expect(r.afiliados[0]!.resumo).toEqual({ indicados: 3, compraram: 2, aguardando: 1, aPagar: 15, pago: 10, revisar: 0 });
  });
  it("tabela ausente: programa indisponível, sem erro", async () => {
    const f = fakeSupabase({ afiliados: { error: { code: "PGRST205" } } });
    expect(await listarAfiliados(f.cliente)).toEqual({ disponivel: false, afiliados: [] });
  });
  it("pagar: chama a função atômica com ids únicos; mensagem clara quando já mudou", async () => {
    const f = fakeSupabase({ afiliados: { data: { id: "af1" } }, "rpc:pagar_comissoes": { data: [{ out_pagamento_id: "p1", out_valor: 30, out_quantidade: 2 }] } });
    expect(await pagarComissoes(f.cliente, { afiliadoId: "af1", indicacaoIds: ["i1", "i1", "i2"], pagoEm: "2026-12-09", por: "u1" })).toEqual({ valor: 30, quantidade: 2 });
    expect(f.chamadas.find((c) => c.tabela === "rpc:pagar_comissoes")!.args[0]).toMatchObject({ _ids: ["i1", "i2"], _afiliado: "af1" });
    const g = fakeSupabase({ afiliados: { data: { id: "af1" } }, "rpc:pagar_comissoes": { error: { message: "indicacoes_invalidas" } } });
    await expect(pagarComissoes(g.cliente, { afiliadoId: "af1", indicacaoIds: ["i1"], pagoEm: "2026-12-09", por: null })).rejects.toThrow(/já foi paga/);
    await expect(pagarComissoes(g.cliente, { afiliadoId: "af1", indicacaoIds: [], pagoEm: "2026-12-09", por: null })).rejects.toThrow();
    await expect(pagarComissoes(g.cliente, { afiliadoId: "af1", indicacaoIds: ["i1"], pagoEm: "09/12/2026", por: null })).rejects.toThrow(/Data/);
  });
  it("pagar: afiliado de outra academia (não aparece na consulta escopada) nem chega a chamar a função", async () => {
    const f = fakeSupabase({ afiliados: { data: null }, "rpc:pagar_comissoes": { data: [{ out_valor: 1, out_quantidade: 1 }] } });
    await expect(pagarComissoes(f.cliente, { afiliadoId: "de-outra", indicacaoIds: ["i1"], pagoEm: "2026-12-09", por: "u1" })).rejects.toThrow(/Afiliado não encontrado/);
    expect(f.chamadas.some((c) => c.tabela === "rpc:pagar_comissoes")).toBe(false);
  });
  it("cancelar: só enquanto não foi paga e com motivo", async () => {
    const bd = banco({ afiliado_indicacoes: [{ id: "i1", status: "liberada" }, { id: "i2", status: "paga" }] });
    const cliente = mem(bd);
    await expect(cancelarIndicacao(cliente, "i1", "x")).rejects.toThrow(/motivo/);
    await cancelarIndicacao(cliente, "i1", "Cadastro duplicado");
    expect(bd["afiliado_indicacoes"]![0]).toMatchObject({ status: "cancelada", motivo: "Cadastro duplicado" });
    await expect(cancelarIndicacao(cliente, "i2", "Tentativa")).rejects.toThrow(/não pode mais/);
    expect(bd["afiliado_indicacoes"]![1]!["status"]).toBe("paga");
  });
});
