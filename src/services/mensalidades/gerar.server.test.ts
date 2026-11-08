import { describe, it, expect, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { gerarMensalidades } from "./gerar.server";

vi.mock("@/services/regra-atraso.server", () => ({ carregarRegraAtraso: async () => ({ multa: 2, juros: 1 }) }));

/** Preços reais do plano Guerreiro: mensal 130, semestral 120/mês, anual 110/mês. */
const VALOR = { mensal: 130, semestral: 120, anual: 110 } as const;

async function rodar(opts: {
  ciclo: keyof typeof VALOR;
  ultimoVencimento: string;
  hoje: string;
  endDate?: string | null;
  antecipar?: boolean;
  /** Quantas parcelas já existem (a última vence em `ultimoVencimento`, as outras um mês antes de cada). */
  existentes?: number;
  pixAutomatico?: "ativa" | "aguardando";
}) {
  const criadas: { value: number; dueDate: string; pixAutomaticAuthorizationId?: string; billingType?: string }[] = [];
  const matricula = {
    id: "m1",
    student_id: "s1",
    cycle: opts.ciclo,
    due_day: Number(opts.ultimoVencimento.slice(8)),
    monthly_amount: VALOR[opts.ciclo],
    end_date: opts.endDate ?? null,
    pix_automatic_authorization_id: opts.pixAutomatico ? "auth_123456789" : null,
    pix_automatic_status: opts.pixAutomatico ?? null,
    payment_method: "pix",
    plans: { name: "Guerreiro" },
    students: { full_name: "Aluno Teste", cpf: "52998224725", email: null, phone: null },
    guardians: null,
  };
  const ano = Number(opts.ultimoVencimento.slice(0, 4));
  const mes = Number(opts.ultimoVencimento.slice(5, 7));
  const dia = opts.ultimoVencimento.slice(8);
  const lista = Array.from({ length: opts.existentes ?? 1 }, (_, i) => {
    const idx = ano * 12 + (mes - 1) - i;
    return { due_date: `${Math.floor(idx / 12)}-${String((idx % 12) + 1).padStart(2, "0")}-${dia}` };
  });
  const { cliente, chamadas } = fakeSupabase({
    enrollments: (m) => (m.includes("update") ? {} : { data: [matricula] }),
    plan_prices: { data: { monthly_amount: 130 } },
    charges: (m) => (m.includes("insert") ? {} : { data: lista }),
  });
  const asaas = {
    getOrCreateCustomer: async () => ({ id: "cus_1" }),
    createPayment: async (d: { value: number; dueDate: string; pixAutomaticAuthorizationId?: string; billingType?: string }) => {
      criadas.push({
        value: d.value,
        dueDate: d.dueDate,
        ...(d.pixAutomaticAuthorizationId ? { pixAutomaticAuthorizationId: d.pixAutomaticAuthorizationId } : {}),
        ...(d.pixAutomaticAuthorizationId && d.billingType ? { billingType: d.billingType } : {}),
      });
      return { id: `pay_${criadas.length}00000`, invoiceUrl: null, pixQrCode: null, pixCopyPaste: null };
    },
    deletePayment: async () => ({}),
  };
  const r = await gerarMensalidades({
    supabase: cliente,
    asaas: asaas as never,
    agora: new Date(`${opts.hoje}T15:00:00Z`),
    ...(opts.antecipar ? { antecipar: true, matriculaId: "m1" } : {}),
  });
  return { r, criadas, chamadas };
}

describe("recorrência: mensal", () => {
  it("gera a parcela do mês seguinte só quando faltam 10 dias ou menos", async () => {
    const cedo = await rodar({ ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-20" });
    expect(cedo.criadas).toEqual([]);
    const na_hora = await rodar({ ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-30" });
    expect(na_hora.criadas).toEqual([{ value: 130, dueDate: "2026-12-10" }]);
  });
  it("não gera duas de uma vez", async () => {
    const { criadas } = await rodar({ ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-30" });
    expect(criadas).toHaveLength(1);
  });
});

describe("recorrência: semestral e anual (mês a mês, valor mensal do ciclo)", () => {
  it("semestral: as parcelas seguintes saem com R$ 120 e não passam de 6 no ciclo", async () => {
    const { criadas } = await rodar({ ciclo: "semestral", ultimoVencimento: "2026-11-20", hoje: "2026-11-20" });
    expect(criadas.every((c) => c.value === 120)).toBe(true);
    // 1ª parcela já foi paga na matrícula: sobram 5 para fechar o semestre.
    expect(criadas.map((c) => c.dueDate)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20", "2027-03-20", "2027-04-20"]);
  });
  it("anual: as parcelas seguintes saem com R$ 110 e não passam de 12 no ciclo", async () => {
    const { criadas } = await rodar({ ciclo: "anual", ultimoVencimento: "2026-11-20", hoje: "2026-11-20" });
    expect(criadas.every((c) => c.value === 110)).toBe(true);
    expect(criadas).toHaveLength(11);
    expect(criadas.at(-1)?.dueDate).toBe("2027-10-20");
  });
});

describe("fim do ciclo: renova como mensal normal", () => {
  it("anual com 12 parcelas: a 10 dias do próximo vencimento, passa a mensal e cobra R$ 130", async () => {
    const { criadas, chamadas } = await rodar({
      ciclo: "anual", ultimoVencimento: "2027-10-20", hoje: "2027-11-12", existentes: 12,
    });
    expect(criadas).toEqual([{ value: 130, dueDate: "2027-11-20" }]);
    const troca = chamadas.find((c) => c.tabela === "enrollments" && c.metodo === "update");
    expect(troca?.args[0]).toEqual({ cycle: "mensal", monthly_amount: 130 });
  });
  it("anual com 12 parcelas, ainda cedo: não cobra nem troca nada", async () => {
    const { criadas, chamadas } = await rodar({
      ciclo: "anual", ultimoVencimento: "2027-10-20", hoje: "2027-09-01", existentes: 12,
    });
    expect(criadas).toEqual([]);
    expect(chamadas.some((c) => c.tabela === "enrollments" && c.metodo === "update")).toBe(false);
  });
  it("semestral com 6 parcelas renova como mensal", async () => {
    const { criadas } = await rodar({
      ciclo: "semestral", ultimoVencimento: "2027-04-20", hoje: "2027-05-12", existentes: 6,
    });
    expect(criadas).toEqual([{ value: 130, dueDate: "2027-05-20" }]);
  });
  it("depois de renovada (mensal) segue uma parcela por mês", async () => {
    const { criadas } = await rodar({
      ciclo: "mensal", ultimoVencimento: "2027-11-20", hoje: "2027-12-12", existentes: 13,
    });
    expect(criadas).toEqual([{ value: 130, dueDate: "2027-12-20" }]);
  });
});

describe("data final", () => {
  it("com data final, não cobra depois dela", async () => {
    const { criadas } = await rodar({
      ciclo: "anual", ultimoVencimento: "2026-11-20", hoje: "2026-11-20", endDate: "2027-02-28",
    });
    expect(criadas.map((c) => c.dueDate)).toEqual(["2026-12-20", "2027-01-20", "2027-02-20"]);
  });
});

describe("antecipar parcela", () => {
  it("gera só a próxima, mesmo faltando muito tempo", async () => {
    const { criadas } = await rodar({
      ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-11", antecipar: true,
    });
    expect(criadas).toEqual([{ value: 130, dueDate: "2026-12-10" }]);
  });
});

describe("Pix Automático", () => {
  it("autorização ativa: a cobrança leva o id da autorização e é PIX", async () => {
    const { criadas } = await rodar({
      ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-30", pixAutomatico: "ativa",
    });
    expect(criadas).toEqual([
      { value: 130, dueDate: "2026-12-10", pixAutomaticAuthorizationId: "auth_123456789", billingType: "PIX" },
    ]);
  });
  it("autorização ativa no plano anual: só cria a parcela dentro da janela do Asaas (10 dias), não o ano todo", async () => {
    const { criadas } = await rodar({
      ciclo: "anual", ultimoVencimento: "2026-11-20", hoje: "2026-11-20", pixAutomatico: "ativa",
    });
    expect(criadas).toEqual([]);
    const perto = await rodar({
      ciclo: "anual", ultimoVencimento: "2026-11-20", hoje: "2026-12-12", pixAutomatico: "ativa",
    });
    expect(perto.criadas).toHaveLength(1);
    expect(perto.criadas[0]?.dueDate).toBe("2026-12-20");
  });
  it("autorização ainda aguardando: cobra PIX comum, sem ligar à autorização", async () => {
    const { criadas } = await rodar({
      ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-30", pixAutomatico: "aguardando",
    });
    expect(criadas).toHaveLength(1);
    expect(criadas[0]?.pixAutomaticAuthorizationId).toBeUndefined();
  });
  it.each([
    ["semestral", 6, "2027-04-20", "2027-05-12", "2027-05-20"],
    ["anual", 12, "2027-10-20", "2027-11-12", "2027-11-20"],
  ] as const)("%s: fechado o ciclo, renova como mensal (R$ 130) e segue ligada à autorização", async (ciclo, n, ultimo, hoje, proximo) => {
    const { criadas } = await rodar({ ciclo, ultimoVencimento: ultimo, hoje, existentes: n, pixAutomatico: "ativa" });
    expect(criadas).toEqual([
      { value: 130, dueDate: proximo, pixAutomaticAuthorizationId: "auth_123456789", billingType: "PIX" },
    ]);
  });
});
