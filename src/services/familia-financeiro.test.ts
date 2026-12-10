import { describe, expect, it, vi } from "vitest";
import { memSupabase, type Linha, type Tabelas } from "@/test/mem-supabase";
import { criarCobrancaDaMatricula, gerarMensalidades } from "@/services/mensalidades/gerar.server";
import { gerarAvisos } from "@/services/avisos/gerar.server";
import { agruparPorAluno } from "@/lib/cobrancas-por-aluno";

vi.mock("@/services/regra-atraso.server", () => ({ carregarRegraAtraso: async () => ({ multa: 2, juros: 1 }) }));

/**
 * Titular que já paga a própria mensalidade e cadastra o filho como dependente (mesmo login, mesmo e-mail, mesmo CPF):
 * o filho tem matrícula e cobranças PRÓPRIAS (PIX separado), no nome do titular, e a recorrência mensal segue a mesma regra.
 */

const CPF_TITULAR = "52998224725";
const MODELOS = ["lembrete_vespera", "vencimento", "atraso"].map((key) => ({ key, active: true, body: "Olá, {{nome}}. {{aluno}} ({{plano}}) vence {{data_vencimento}}. {{link_regularizacao}}" }));
const somaDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

async function rodar() {
  const titular = { id: "g1", full_name: "Luiz Lincon", cpf: CPF_TITULAR, email: "luiz@exemplo.com", phone: "11999990001" };
  const bd: Tabelas = { students: [], enrollments: [], charges: [], notificacoes: [], whatsapp_templates: MODELOS, plan_prices: [
    { plan_id: "Guerreiro", cycle: "mensal", monthly_amount: 130 }, { plan_id: "Competidor", cycle: "mensal", monthly_amount: 150 },
  ] };
  let hoje = "2026-12-01";
  const { cliente } = memSupabase(bd, {
    unico: { charges: [{ cols: ["enrollment_id", "due_date"], onde: (l) => l["product_id"] == null && l["status"] !== "cancelado" }] },
    aoInserir: (t, l) => {
      if (t === "charges") {
        const m = bd["enrollments"]!.find((e) => e["id"] === l["enrollment_id"])!;
        Object.assign(l, { product_id: l["product_id"] ?? null, cancelada_por_trava: false, enrollments: m, students: m["studentRef"] });
      }
    },
  });
  const clientes: { cpf: string; id: string }[] = [];
  const pagamentos: Linha[] = [];
  const asaas = {
    getOrCreateCustomer: async (c: { cpfCnpj: string }) => {
      const id = `cus_${c.cpfCnpj}`;
      clientes.push({ cpf: c.cpfCnpj, id });
      return { id };
    },
    createPayment: async (d: Linha) => {
      const id = `pay_${pagamentos.length + 1}`;
      pagamentos.push({ id, customer: d["customer"], value: d["value"], dueDate: d["dueDate"], ref: d["externalReference"] });
      return { id, invoiceUrl: `https://asaas.test/i/${id}`, pixQrCode: "qr", pixCopyPaste: `pix-${id}` };
    },
    deletePayment: async () => ({}),
  };

  // 1 mês depois: o titular (adulto) já paga a própria mensalidade
  const luiz = { id: "s1", full_name: "Luiz Lincon", cpf: CPF_TITULAR, email: titular.email, phone: titular.phone, is_minor: false, status: "ativo", guardian_students: [] };
  const pedro = { id: "s2", full_name: "Pedro Lincon", cpf: null, email: titular.email, phone: null, is_minor: true, status: "ativo", guardian_students: [{ is_payer: true, relationship: "filho(a)", guardians: { id: "g1", full_name: "Luiz Lincon", phone: titular.phone, email: titular.email } }] };
  bd["students"]!.push(luiz, pedro);
  const matricula = (id: string, aluno: Linha, plano: string, valor: number, guardians: Linha | null): Linha => ({
    id, student_id: aluno["id"], plan_id: plano, cycle: "mensal", due_day: 10, monthly_amount: valor, end_date: null, payment_method: "pix",
    pix_automatic_authorization_id: null, pix_automatic_status: null, status: "ativa", plans: { name: plano }, plan: { name: plano },
    students: aluno, studentRef: aluno, guardians,
  });
  const mLuiz = matricula("m1", luiz, "Guerreiro", 130, null);
  const mPedro = matricula("m2", pedro, "Competidor", 150, titular);
  bd["enrollments"]!.push(mLuiz, mPedro);
  await criarCobrancaDaMatricula({ supabase: cliente, asaas: asaas as never, agora: new Date(`${hoje}T15:00:00Z`) }, mLuiz, "2026-12-10");
  await criarCobrancaDaMatricula({ supabase: cliente, asaas: asaas as never, agora: new Date(`${hoje}T15:00:00Z`) }, mPedro, "2026-12-10");

  for (let d = 0; d < 200; d++) {
    hoje = somaDias("2026-12-01", d);
    const agora = new Date(`${hoje}T15:00:00Z`);
    for (const c of bd["charges"]!) {
      if (c["status"] === "pendente" && c["due_date"] < hoje) c["status"] = "vencido";
      // o titular paga a própria mensalidade em dia; a do filho em fevereiro/2027 fica em atraso por 20 dias
      const doFilho = c["enrollment_id"] === "m2";
      const atrasa = doFilho && String(c["due_date"]).startsWith("2027-02");
      if ((c["status"] === "pendente" || c["status"] === "vencido") && hoje >= somaDias(String(c["due_date"]), atrasa ? 20 : 0)) {
        c["status"] = "pago";
        c["paid_at"] = hoje;
      }
    }
    await gerarMensalidades({ supabase: cliente, asaas: asaas as never, agora });
    await gerarAvisos({ supabase: cliente, agora });
  }
  return { bd, clientes, pagamentos };
}

describe("titular + filho dependente: financeiro separado, recorrência igual", () => {
  it("cada um tem as próprias cobranças mensais (PIX separado), no mesmo cliente do Asaas (o titular)", async () => {
    const { bd, clientes, pagamentos } = await rodar();
    const doTitular = bd["charges"]!.filter((c) => c["enrollment_id"] === "m1");
    const doFilho = bd["charges"]!.filter((c) => c["enrollment_id"] === "m2");
    // recorrência igual: uma por mês, mesmo dia, sem lacuna, para os dois
    const meses = (l: Linha[]) => l.map((c) => String(c["due_date"]).slice(0, 7)).sort();
    expect(meses(doTitular)).toEqual(meses(doFilho));
    expect(new Set(meses(doTitular)).size).toBe(meses(doTitular).length);
    expect(doTitular.length).toBeGreaterThanOrEqual(7);
    expect(doTitular.every((c) => Number(c["amount"]) === 130)).toBe(true);
    expect(doFilho.every((c) => Number(c["amount"]) === 150)).toBe(true);
    // PIX separados: cada cobrança tem o próprio pagamento no Asaas
    const ids = bd["charges"]!.map((c) => c["asaas_payment_id"]);
    expect(new Set(ids).size).toBe(ids.length);
    // tudo no nome do titular (mesmo CPF, mesmo cliente), e cada pagamento carrega a matrícula certa
    expect(new Set(clientes.map((c) => c.id))).toEqual(new Set([`cus_${CPF_TITULAR}`]));
    expect(pagamentos.every((p) => p["customer"] === `cus_${CPF_TITULAR}`)).toBe(true);
    expect(pagamentos.filter((p) => String(p["ref"]).startsWith("m2:")).length).toBe(doFilho.length);
  });

  it("o atraso do filho não mexe nas cobranças do titular", async () => {
    const { bd } = await rodar();
    expect(bd["charges"]!.filter((c) => c["enrollment_id"] === "m1").every((c) => c["status"] === "pago")).toBe(true);
    const atrasada = bd["charges"]!.find((c) => c["enrollment_id"] === "m2" && String(c["due_date"]).startsWith("2027-02"))!;
    expect(atrasada["paid_at"] > atrasada["due_date"]).toBe(true);
  });

  it("os avisos de cada cobrança vão ao titular, cada um com o nome do aluno certo", async () => {
    const { bd } = await rodar();
    // WhatsApp de cobrança só sai no dia do vencimento; véspera e atraso seguem por e-mail. Aqui vale qualquer canal.
    const wa = bd["notificacoes"]!;
    const doFilho = wa.filter((n) => n["student_id"] === "s2");
    const doTitular = wa.filter((n) => n["student_id"] === "s1");
    expect(doFilho.length).toBeGreaterThan(0);
    expect(doTitular.length).toBeGreaterThan(0);
    // filho: aviso vai ao responsável (titular) e fala do filho; titular: fala dele mesmo
    expect(doFilho.every((n) => n["destinatario_tipo"] === "responsavel" && String(n["texto"]).includes("Pedro Lincon") && String(n["texto"]).startsWith("Olá, Luiz."))).toBe(true);
    expect(doTitular.every((n) => n["destinatario_tipo"] === "aluno" && String(n["texto"]).includes("Luiz Lincon"))).toBe(true);
    const chaves = bd["notificacoes"]!.map((n) => n["chave"]);
    expect(new Set(chaves).size).toBe(chaves.length);
  });

  it("a tela do titular separa o PIX do adulto e do kids (um bloco para cada)", async () => {
    const { bd } = await rodar();
    const abertas = bd["charges"]!.filter((c) => c["due_date"] >= "2027-06-01").map((c) => ({ ...c, students: c["students"] }));
    const grupos = agruparPorAluno(abertas as never, new Map([["s2", "filho(a)"]]));
    expect(grupos.map((g) => [g.nome, g.tipo])).toEqual([["Luiz Lincon", "titular"], ["Pedro Lincon", "kids"]]);
    expect(new Set(grupos.flatMap((g) => g.cobrancas.map((c) => c.id))).size).toBe(abertas.length);
  });
});
