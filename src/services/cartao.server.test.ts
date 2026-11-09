import { describe, it, expect, vi, afterEach } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { trocarCartaoDaMatricula, CartaoNegadoError, CartaoRecusadoError } from "./cartao.server";
import type { CartaoPronto } from "@/lib/cartao";

const CARTAO: CartaoPronto = { holderName: "Maria Silva", number: "4111111111111111", expiryMonth: "12", expiryYear: "2030", ccv: "123", postalCode: "01310100", addressNumber: "100" };

function montar(opts: { dono?: string; papel?: boolean; metodo?: string; cartaoAntigo?: string | null; tokenizar?: "ok" | "falha"; semEmail?: boolean }) {
  const matricula = {
    id: "m1",
    payment_method: opts.metodo ?? "cartao_credito",
    cartao_id: opts.cartaoAntigo === undefined ? "k_antigo" : opts.cartaoAntigo,
    payer_guardian_id: "g1",
    students: { full_name: "Pedro", cpf: "11111111111", email: null, phone: null, user_id: null },
    guardians: { full_name: "Maria Silva", cpf: "529.982.247-25", email: opts.semEmail ? null : "maria@x.com", phone: "(11) 99999-0000", user_id: opts.dono ?? "u_maria" },
  };
  const { cliente, chamadas } = fakeSupabase({
    enrollments: (m) => (m.includes("update") ? {} : { data: matricula }),
    user_roles: { data: opts.papel ? { role: "admin" } : null },
    cartoes_salvos: (m) => (m.includes("insert") ? { data: { id: "k_novo" } } : {}),
  });
  const tokenizarCartao = vi.fn(async (_d: unknown) => {
    if (opts.tokenizar === "falha") throw new Error("Asaas API error: 400 " + JSON.stringify({ creditCard: CARTAO.number }));
    return { token: "tok_novo", brand: "visa", last4: "1111" };
  });
  const asaas = { getOrCreateCustomer: vi.fn(async () => ({ id: "cus_1" })), tokenizarCartao };
  return { cliente, chamadas, asaas, tokenizarCartao };
}

const rodar = (m: ReturnType<typeof montar>, userId = "u_maria") =>
  trocarCartaoDaMatricula(m.cliente, { userId, matriculaId: "m1", cartao: CARTAO, remoteIp: "200.1.2.3", asaas: m.asaas as never });

afterEach(() => vi.restoreAllMocks());

describe("trocar cartão", () => {
  it("o responsável troca: tokeniza no cliente do Asaas, liga à matrícula e desativa o cartão antigo", async () => {
    const m = montar({});
    const r = await rodar(m);
    expect(r).toEqual({ brand: "visa", last4: "1111" });
    expect(m.tokenizarCartao).toHaveBeenCalledOnce();
    expect(m.tokenizarCartao.mock.calls[0]![0]).toMatchObject({ customer: "cus_1", remoteIp: "200.1.2.3", creditCardHolderInfo: { cpfCnpj: "52998224725", email: "maria@x.com" } });
    const ins = m.chamadas.find((c) => c.tabela === "cartoes_salvos" && c.metodo === "insert")?.args[0];
    expect(ins).toMatchObject({ token: "tok_novo", brand: "visa", last4: "1111", status: "ativo", remote_ip: "200.1.2.3" });
    // O número do cartão nunca é gravado.
    expect(JSON.stringify(m.chamadas)).not.toContain(CARTAO.number);
    expect(m.chamadas.find((c) => c.tabela === "enrollments" && c.metodo === "update")?.args[0]).toEqual({ cartao_id: "k_novo" });
    const antigo = m.chamadas.filter((c) => c.tabela === "cartoes_salvos" && c.metodo === "update").map((c) => c.args[0]);
    expect(antigo).toContainEqual({ status: "removido", motivo_recusa: null });
  });

  it("a administração também pode trocar", async () => {
    const m = montar({ dono: "outra_pessoa", papel: true });
    await expect(rodar(m)).resolves.toMatchObject({ last4: "1111" });
  });

  it("quem não é o pagador nem administração recebe 'não encontrada' e nada é tokenizado", async () => {
    const m = montar({});
    await expect(rodar(m, "u_estranho")).rejects.toThrow(CartaoNegadoError);
    await expect(rodar(m, "u_estranho")).rejects.toThrow("Matrícula não encontrada.");
    expect(m.tokenizarCartao).not.toHaveBeenCalled();
  });

  it("matrícula que não é paga no cartão é recusada", async () => {
    const m = montar({ metodo: "pix" });
    await expect(rodar(m)).rejects.toThrow("não é paga no cartão");
    expect(m.tokenizarCartao).not.toHaveBeenCalled();
  });

  it("pagador sem e-mail: pede o cadastro completo antes de falar com o Asaas", async () => {
    const m = montar({ semEmail: true });
    await expect(rodar(m)).rejects.toThrow("CPF e e-mail");
    expect(m.tokenizarCartao).not.toHaveBeenCalled();
  });

  it("falha na tokenização: mensagem segura, nada gravado, e o número não vai para o log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const m = montar({ tokenizar: "falha" });
    await expect(rodar(m)).rejects.toThrow(CartaoRecusadoError);
    expect(m.chamadas.some((c) => c.tabela === "cartoes_salvos" && c.metodo === "insert")).toBe(false);
    expect(m.chamadas.some((c) => c.tabela === "enrollments" && c.metodo === "update")).toBe(false);
    // O erro do Asaas (que aqui ecoa o número) não chega a nenhum log.
    expect(JSON.stringify(log.mock.calls)).not.toContain(CARTAO.number);
  });
});
