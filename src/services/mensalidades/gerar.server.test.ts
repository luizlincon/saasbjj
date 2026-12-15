import { describe, it, expect, vi } from "vitest";
import { fakeSupabase } from "@/test/fake-supabase";
import { gerarMensalidades } from "./gerar.server";

vi.mock("@/services/regra-atraso.server", () => ({ carregarRegraAtraso: async () => ({ multa: 2, juros: 1 }) }));

/** Preços reais da produção (valor MENSAL de cada ciclo). */
const PRECOS = {
  Guerreiro: { mensal: 130, semestral: 120, anual: 110 },
  Competidor: { mensal: 150, semestral: 145, anual: 130 },
  Elite: { mensal: 220, semestral: 210, anual: 190 },
} as const;
type Plano = keyof typeof PRECOS;
const VALOR = PRECOS.Guerreiro;

async function rodar(opts: {
  ciclo: keyof typeof VALOR;
  ultimoVencimento: string;
  hoje: string;
  endDate?: string | null;
  antecipar?: boolean;
  /** Quantas parcelas já existem (a última vence em `ultimoVencimento`, as outras um mês antes de cada). */
  existentes?: number;
  pixAutomatico?: "ativa" | "aguardando";
  plano?: Plano;
  cartao?: boolean;
  /** Sobrepõe o valor da matrícula (0 = cortesia). */
  valor?: number;
}) {
  const precos = PRECOS[opts.plano ?? "Guerreiro"];
  const criadas: { value: number; dueDate: string; pixAutomaticAuthorizationId?: string; billingType?: string }[] = [];
  const matricula = {
    id: "m1",
    student_id: "s1",
    cycle: opts.ciclo,
    due_day: Number(opts.ultimoVencimento.slice(8)),
    monthly_amount: opts.valor ?? precos[opts.ciclo],
    end_date: opts.endDate ?? null,
    pix_automatic_authorization_id: opts.pixAutomatico ? "auth_123456789" : null,
    pix_automatic_status: opts.pixAutomatico ?? null,
    payment_method: opts.cartao ? "cartao_credito" : "pix",
    plans: { name: opts.plano ?? "Guerreiro" },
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
    plan_prices: { data: { monthly_amount: precos.mensal } },
    charges: (m) => (m.includes("insert") ? {} : { data: lista }),
  });
  const asaas = {
    getOrCreateCustomer: async () => ({ id: "cus_1" }),
    createPayment: async (d: { value: number; dueDate: string; pixAutomaticAuthorizationId?: string; billingType?: string }) => {
      criadas.push({
        value: d.value,
        dueDate: d.dueDate,
        ...(d.pixAutomaticAuthorizationId ? { pixAutomaticAuthorizationId: d.pixAutomaticAuthorizationId } : {}),
        ...((d.pixAutomaticAuthorizationId || d.billingType === "UNDEFINED") && d.billingType ? { billingType: d.billingType } : {}),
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

describe("cortesia: matrícula ativa com valor zero nunca é cobrada", () => {
  it("não cria cobrança nem registra falha, mesmo com o próximo vencimento dentro da janela", async () => {
    const { r, criadas } = await rodar({ ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-30", valor: 0 });
    expect(criadas).toEqual([]);
    expect(r.falhas).toEqual([]);
    expect(r.geradas).toBe(0);
    expect(r.puladas).toBe(1);
  });
  it("quem paga continua sendo cobrado normalmente", async () => {
    const { criadas } = await rodar({ ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-30" });
    expect(criadas).toHaveLength(1);
  });
});

describe("cupom de meses pagos: 6 parcelas de cortesia já pagas e o Asaas assume no 7º mês", () => {
  // As 6 parcelas (dez/2026 a mai/2027) existem; a matrícula guarda o valor REAL (R$ 110), não zero.
  it("durante os meses de cortesia não cria nada", async () => {
    const { criadas, r } = await rodar({ ciclo: "mensal", ultimoVencimento: "2027-05-15", existentes: 6, valor: 110, hoje: "2027-02-10" });
    expect(criadas).toEqual([]);
    expect(r.falhas).toEqual([]);
  });
  it("a 10 dias do 7º vencimento cria a cobrança do mês 7 pelo valor real, uma só", async () => {
    const { criadas, r } = await rodar({ ciclo: "mensal", ultimoVencimento: "2027-05-15", existentes: 6, valor: 110, hoje: "2027-06-05" });
    expect(criadas).toEqual([{ value: 110, dueDate: "2027-06-15" }]);
    expect(r.geradas).toBe(1);
  });
});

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

describe.each(Object.keys(PRECOS) as Plano[])("plano %s: mesma regra em todos os ciclos, com PIX comum e com PIX Automático", (plano) => {
  const p = PRECOS[plano];
  // Cartão: não guardamos o cartão, então a cobrança sai como fatura (o aluno escolhe a forma ao pagar). Mesmos valores e datas.
  describe.each([
    ["PIX comum", undefined, false],
    ["PIX Automático", "ativa" as const, false],
    ["Cartão de crédito", undefined, true],
  ])("%s", (_nome, pixAutomatico, cartao) => {
    const extra = { ...(pixAutomatico ? { pixAutomatico } : {}), ...(cartao ? { cartao } : {}) };
    const autorizacao = pixAutomatico
      ? { pixAutomaticAuthorizationId: "auth_123456789", billingType: "PIX" }
      : cartao
        ? { billingType: "UNDEFINED" }
        : {};

    it("mensal: uma parcela por mês, pelo valor mensal", async () => {
      const { criadas } = await rodar({ plano, ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-30", ...extra });
      expect(criadas).toEqual([{ value: p.mensal, dueDate: "2026-12-10", ...autorizacao }]);
    });
    it("semestral: parcelas pelo valor do ciclo e nunca passa de 6 no total", async () => {
      const { criadas } = await rodar({ plano, ciclo: "semestral", ultimoVencimento: "2026-11-20", hoje: "2026-11-20", ...extra });
      expect(criadas.every((c) => c.value === p.semestral)).toBe(true);
      // PIX Automático: só dentro da janela do Asaas (10 dias); o resto sai à medida que o tempo passa.
      expect(criadas.length).toBe(pixAutomatico ? 0 : 5);
    });
    it("anual: parcelas pelo valor do ciclo e nunca passa de 12 no total", async () => {
      const { criadas } = await rodar({ plano, ciclo: "anual", ultimoVencimento: "2026-11-20", hoje: "2026-11-20", ...extra });
      expect(criadas.every((c) => c.value === p.anual)).toBe(true);
      expect(criadas.length).toBe(pixAutomatico ? 0 : 11);
    });
    it("semestral fechado: renova como mensal pelo preço mensal do plano", async () => {
      const { criadas, chamadas } = await rodar({
        plano, ciclo: "semestral", ultimoVencimento: "2027-04-20", hoje: "2027-05-12", existentes: 6, ...extra,
      });
      expect(criadas).toEqual([{ value: p.mensal, dueDate: "2027-05-20", ...autorizacao }]);
      expect(chamadas.find((c) => c.tabela === "enrollments" && c.metodo === "update")?.args[0]).toEqual({
        cycle: "mensal",
        monthly_amount: p.mensal,
      });
    });
    it("anual fechado: renova como mensal pelo preço mensal do plano", async () => {
      const { criadas } = await rodar({
        plano, ciclo: "anual", ultimoVencimento: "2027-10-20", hoje: "2027-11-12", existentes: 12, ...extra,
      });
      expect(criadas).toEqual([{ value: p.mensal, dueDate: "2027-11-20", ...autorizacao }]);
    });
    it("antecipar: gera só a próxima parcela", async () => {
      const { criadas } = await rodar({
        plano, ciclo: "mensal", ultimoVencimento: "2026-11-10", hoje: "2026-11-11", antecipar: true, ...extra,
      });
      expect(criadas).toHaveLength(1);
    });
  });
});

describe("criarCobrancaDaMatricula com PIX Automático ativo", () => {
  const matricula = {
    id: "m1", student_id: "s1", monthly_amount: 130, payment_method: "pix",
    pix_automatic_authorization_id: "auth_123456789", pix_automatic_status: "ativa", plans: { name: "Guerreiro" },
    students: { full_name: "Aluno Teste", cpf: "52998224725", email: null, phone: null }, guardians: null,
  };
  async function criar(vencimento: string) {
    const enviados: Record<string, unknown>[] = [];
    const { cliente } = fakeSupabase({ charges: {} });
    const { criarCobrancaDaMatricula } = await import("./gerar.server");
    await criarCobrancaDaMatricula(
      {
        supabase: cliente,
        agora: new Date("2026-11-10T15:00:00Z"),
        asaas: {
          getOrCreateCustomer: async () => ({ id: "cus_1" }),
          createPayment: async (d: Record<string, unknown>) => { enviados.push(d); return { id: "pay_1", invoiceUrl: null, pixQrCode: null, pixCopyPaste: null }; },
          deletePayment: async () => ({}),
        } as never,
      },
      matricula,
      vencimento,
    );
    return enviados[0]!;
  }
  it("vencimento dentro da janela de 10 dias: liga à autorização", async () => {
    expect(await criar("2026-11-18")).toMatchObject({ billingType: "PIX", pixAutomaticAuthorizationId: "auth_123456789" });
  });
  it("vencimento distante (ex.: destrancar matrícula): sai como PIX comum, sem autorização (o Asaas recusaria)", async () => {
    const d = await criar("2026-12-05");
    expect(d).toMatchObject({ billingType: "PIX" });
    expect(d).not.toHaveProperty("pixAutomaticAuthorizationId");
  });
});
