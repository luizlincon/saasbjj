import { describe, expect, it, vi } from "vitest";
import { fakeSupabase, gravou } from "@/test/fake-supabase";
import { gerarMensalidades } from "@/services/mensalidades/gerar.server";
import { gerarAvisos } from "./gerar.server";
import { proximoVencimento } from "@/lib/mensalidades";

vi.mock("@/services/regra-atraso.server", () => ({ carregarRegraAtraso: async () => ({ multa: 2, juros: 1 }) }));

/**
 * Jornada de 10 alunos, um em cada situação crítica de valor mensal, ao longo de 15 meses (recorrência + renovação)
 * e com os modelos REAIS de WhatsApp da produção (véspera, vencimento e atraso).
 */

const PRECOS = {
  Guerreiro: { mensal: 130, semestral: 120, anual: 110 },
  Competidor: { mensal: 150, semestral: 145, anual: 130 },
  Elite: { mensal: 220, semestral: 210, anual: 190 },
} as const;
type Plano = keyof typeof PRECOS;
type Ciclo = "mensal" | "semestral" | "anual";

// 10 alunos: 9 combinações plano × ciclo + 1 com vencimento no dia 31 (mês curto).
const ALUNOS: { n: number; plano: Plano; ciclo: Ciclo; dia: number }[] = [
  ...(Object.keys(PRECOS) as Plano[]).flatMap((plano, i) =>
    (["mensal", "semestral", "anual"] as Ciclo[]).map((ciclo, j) => ({ n: i * 3 + j + 1, plano, ciclo, dia: 10 })),
  ),
  { n: 10, plano: "Guerreiro", ciclo: "mensal", dia: 31 },
];

const diasAntes = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) - d * 86_400_000).toISOString().slice(0, 10);

async function simular(a: (typeof ALUNOS)[number], primeiro: string, meses: number) {
  const precos = PRECOS[a.plano];
  const matricula: Record<string, unknown> = {
    id: `m${a.n}`, student_id: `s${a.n}`, cycle: a.ciclo, due_day: a.dia, monthly_amount: precos[a.ciclo],
    end_date: null, pix_automatic_authorization_id: null, pix_automatic_status: null, payment_method: "pix",
    plans: { name: a.plano }, students: { full_name: `Aluno ${a.n}`, cpf: "52998224725", email: null, phone: null }, guardians: null,
  };
  const lista: { due_date: string }[] = [{ due_date: primeiro }];
  const cobradas: { value: number; dueDate: string }[] = [];

  for (let i = 0; i < meses; i++) {
    const ultimo = lista.map((l) => l.due_date).sort().at(-1)!;
    const proximo = proximoVencimento(ultimo, a.dia, 1);
    const hoje = diasAntes(proximo, 8); // dentro da janela de 10 dias
    const { cliente, chamadas } = fakeSupabase({
      enrollments: (m) => (m.includes("update") ? {} : { data: [matricula] }),
      plan_prices: { data: { monthly_amount: precos.mensal } },
      charges: (m) => (m.includes("insert") ? {} : { data: lista }),
    });
    const asaas = {
      getOrCreateCustomer: async () => ({ id: "cus" }),
      createPayment: async (d: { value: number; dueDate: string }) => {
        cobradas.push({ value: d.value, dueDate: d.dueDate });
        lista.unshift({ due_date: d.dueDate });
        return { id: `pay_${cobradas.length}00000`, invoiceUrl: "https://asaas.test/i", pixQrCode: null, pixCopyPaste: null };
      },
      deletePayment: async () => ({}),
    };
    await gerarMensalidades({ supabase: cliente, asaas: asaas as never, agora: new Date(`${hoje}T15:00:00Z`) });
    const upd = chamadas.find((c) => c.tabela === "enrollments" && c.metodo === "update")?.args[0] as Record<string, unknown> | undefined;
    if (upd) Object.assign(matricula, upd);
  }
  return { cobradas, matricula };
}

describe("recorrência de 15 meses, 10 alunos", () => {
  for (const a of ALUNOS) {
    it(`aluno ${a.n}: ${a.plano} ${a.ciclo}, vence dia ${a.dia}`, async () => {
      const { cobradas, matricula } = await simular(a, "2026-11-10".replace("10", String(a.dia)), 15);
      const p = PRECOS[a.plano];
      const duracao = a.ciclo === "mensal" ? 0 : a.ciclo === "semestral" ? 6 : 12;

      // sem duplicata e um vencimento por mês, em ordem
      const datas = cobradas.map((c) => c.dueDate);
      expect(new Set(datas).size).toBe(datas.length);
      const meses = datas.map((d) => d.slice(0, 7));
      expect(new Set(meses).size).toBe(meses.length);

      // dia 31: nunca cai em mês errado (fevereiro vira 28/29)
      if (a.dia === 31) {
        for (const d of datas) {
          const [y, m, dd] = d.split("-").map(Number) as [number, number, number];
          expect(dd).toBe(Math.min(31, new Date(Date.UTC(y!, m!, 0)).getUTCDate()));
        }
      }

      // valores: o do ciclo dentro do ciclo, o mensal do plano depois da renovação
      const valores = cobradas.map((c) => c.value);
      if (a.ciclo === "mensal") {
        expect(valores.every((v) => v === p.mensal)).toBe(true);
      } else {
        const noCiclo = valores.slice(0, duracao - 1);
        const depois = valores.slice(duracao - 1);
        expect(noCiclo.every((v) => v === p[a.ciclo])).toBe(true);
        expect(depois.length).toBeGreaterThan(0);
        expect(depois.every((v) => v === p.mensal)).toBe(true);
        expect(matricula["cycle"]).toBe("mensal");
      }
      // 1ª rodada: mensal gera 1; semestral 5 e anual 11 (o resto do ciclo). Depois, 1 por mês nas 14 rodadas seguintes.
      expect(cobradas.length).toBe((duracao ? duracao - 1 : 1) + 14);
    });
  }
});

// ---- mensagens (modelos reais da produção) ----
const MODELOS = [
  { key: "lembrete_vespera", body: "Olá, {{nome}}. A mensalidade de {{aluno}} (plano {{plano}}) vence amanhã, {{data_vencimento}}. Pague pelo link e mantenha tudo em dia: {{link_regularizacao}}" },
  { key: "vencimento", body: "Olá, {{nome}}. A mensalidade de {{aluno}} (plano {{plano}}) vence hoje, {{data_vencimento}}. Pague pelo link: {{link_regularizacao}}" },
  { key: "atraso", body: "Olá, {{nome}}. A cobrança de {{aluno}} está em atraso há {{dias_atraso}} dia(s). Regularize pelo link para evitar juros e manter tudo em dia: {{link_regularizacao}}" },
];

function aluno(a: (typeof ALUNOS)[number], extra: Record<string, unknown> = {}, venc = "2026-11-10") {
  return {
    id: `c${a.n}`, due_date: venc, status: "pendente", invoice_url: `https://asaas.test/i/${a.n}`,
    enrollments: { status: "ativa", plan: { name: a.plano } },
    students: {
      id: `s${a.n}`, full_name: `Aluno${a.n} Silva`, phone: `1199999${String(1000 + a.n)}`, email: `a${a.n}@ex.com`,
      is_minor: false, status: "ativo", guardian_students: [], ...extra,
    },
  };
}

async function avisos(cobrancas: unknown[], hojeUTC: string) {
  const f = fakeSupabase({
    charges: { data: cobrancas },
    whatsapp_templates: { data: MODELOS },
    notificacoes: { data: [{ id: "n" }] },
  });
  await gerarAvisos({ supabase: f.cliente, agora: new Date(hojeUTC) });
  return (gravou(f.chamadas, "notificacoes", "upsert")[0]?.args[0] ?? []) as Record<string, unknown>[];
}

describe("mensagens de WhatsApp dos 10 alunos", () => {
  const wa = (l: Record<string, unknown>[]) => l.filter((x) => x["canal"] === "whatsapp");

  it("véspera, vencimento e atraso: texto certo para cada um dos 10, sem sobra de {{ }} e com o link", async () => {
    const dias: [string, string, RegExp][] = [
      ["2026-11-09T15:00:00Z", "lembrete_vespera", /vence amanhã, 10\/11\/2026/],
      ["2026-11-10T15:00:00Z", "vencimento", /vence hoje, 10\/11\/2026/],
      ["2026-11-13T15:00:00Z", "atraso", /atraso há 3 dia\(s\)/],
    ];
    for (const [agora, tipo, regex] of dias) {
      const linhas = wa(await avisos(ALUNOS.map((a) => aluno(a)), agora));
      // A véspera não gera WhatsApp (só e-mail); vencimento e atraso sim.
      if (tipo === "lembrete_vespera") {
        expect(linhas).toHaveLength(0);
        continue;
      }
      expect(linhas).toHaveLength(10);
      for (const l of linhas) {
        expect(l["tipo"]).toBe(tipo);
        expect(l["status"]).toBe("pendente");
        const t = String(l["texto"]);
        expect(t).toMatch(regex);
        expect(t).not.toContain("{{");
        expect(t).toContain("https://asaas.test/i/");
        expect(t).toMatch(/^Olá, Aluno\d+\./);
        expect(l["destino"]).toMatch(/^55?\d{10,13}$/);
      }
    }
  });

  it("nunca manda no mesmo dia e sempre dentro de 8h-20h: aviso gerado de madrugada só sai na abertura", async () => {
    const linhas = wa(await avisos([aluno(ALUNOS[0]!)], "2026-11-10T06:00:00Z")); // 03:00 em Brasília
    expect(new Date(String(linhas[0]!["enviar_apos"])).getUTCHours()).toBe(11); // 08:00 BRT
  });

  it("idempotência: a chave de cada aviso é única por cobrança, nível, destinatário e canal", async () => {
    const linhas = await avisos(ALUNOS.map((a) => aluno(a)), "2026-11-10T15:00:00Z");
    const chaves = linhas.map((l) => String(l["chave"]));
    expect(new Set(chaves).size).toBe(chaves.length);
    const de = await avisos(ALUNOS.map((a) => aluno(a)), "2026-11-10T18:00:00Z");
    expect(de.map((l) => l["chave"])).toEqual(linhas.map((l) => l["chave"])); // mesma chave no mesmo dia → banco ignora
  });

  it("menor de idade: a mensagem vai para o responsável, em nome do responsável", async () => {
    const menor = aluno(ALUNOS[1]!, {
      is_minor: true, phone: null,
      guardian_students: [{ guardians: { id: "g1", full_name: "Maria Mãe", phone: "11988887777", email: null } }],
    });
    const l = wa(await avisos([menor], "2026-11-10T15:00:00Z"));
    expect(l).toHaveLength(1);
    expect(l[0]!["destinatario_tipo"]).toBe("responsavel");
    expect(String(l[0]!["texto"])).toMatch(/^Olá, Maria\. A mensalidade de Aluno2 Silva/);
  });

  it("sem telefone: fica 'sem_destino' (não some em silêncio)", async () => {
    const l = wa(await avisos([aluno(ALUNOS[2]!, { phone: null })], "2026-11-10T15:00:00Z"));
    expect(l[0]!["status"]).toBe("sem_destino");
  });

  it("sem link de pagamento: não envia mensagem sem link ('falhou: sem link')", async () => {
    const c = { ...aluno(ALUNOS[3]!), invoice_url: null };
    const l = wa(await avisos([c], "2026-11-10T15:00:00Z"));
    expect(l[0]!["status"]).toBe("falhou");
  });

  it("matrícula suspensa/cancelada ou cobrança paga não recebe aviso", async () => {
    const susp = { ...aluno(ALUNOS[4]!), enrollments: { status: "suspensa", plan: { name: "Elite" } } };
    const paga = { ...aluno(ALUNOS[5]!), status: "pago" };
    expect(await avisos([susp, paga], "2026-11-10T15:00:00Z")).toHaveLength(0);
  });

  it("atraso longo: níveis 0, 3 e 7 geram avisos distintos (sem inundar)", async () => {
    const c = aluno(ALUNOS[6]!);
    const chaves = new Set<string>();
    for (const dia of ["2026-11-11", "2026-11-13", "2026-11-17", "2026-11-20"]) {
      for (const l of wa(await avisos([c], `${dia}T15:00:00Z`))) chaves.add(String(l["chave"]));
    }
    expect(chaves.size).toBe(3); // n=0 (dia 11), n=3 (13) e n=7 (17); o dia 20 repete o nível 7
  });
});
