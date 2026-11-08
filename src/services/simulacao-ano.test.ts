import { describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { memSupabase, type Linha, type Tabelas } from "@/test/mem-supabase";
import { criarCobrancaDaMatricula, gerarMensalidades } from "@/services/mensalidades/gerar.server";
import { gerarAvisos } from "@/services/avisos/gerar.server";
import { graduarEmLote } from "@/services/graduacao-lote.server";
import { diasEntre, proximoVencimentoApos } from "@/lib/mensalidades";

vi.mock("@/services/regra-atraso.server", () => ({ carregarRegraAtraso: async () => ({ multa: 2, juros: 1 }) }));

/**
 * SIMULAÇÃO DE UM ANO com 100 alunos, usando o código real de geração de mensalidades, régua de avisos e graduação em
 * massa sobre um banco em memória (com estado) e um Asaas simulado. Nenhum dado real, nenhuma cobrança real.
 */

const PRECOS = {
  Guerreiro: { mensal: 130, semestral: 120, anual: 110 },
  Competidor: { mensal: 150, semestral: 145, anual: 130 },
  Elite: { mensal: 220, semestral: 210, anual: 190 },
} as const;
type Plano = keyof typeof PRECOS;
type Ciclo = "mensal" | "semestral" | "anual";
const PLANOS: Plano[] = ["Guerreiro", "Competidor", "Elite"];
const CICLOS: Ciclo[] = ["mensal", "semestral", "anual"];
const METODOS = ["pix", "pix_automatico", "cartao_credito"] as const;
const DIAS = [1, 5, 8, 10, 15, 20, 25, 28, 30, 31];
const N = 100;

const MODELOS = [
  { key: "lembrete_vespera", body: "Olá, {{nome}}. A mensalidade de {{aluno}} (plano {{plano}}) vence amanhã, {{data_vencimento}}. Pague pelo link e mantenha tudo em dia: {{link_regularizacao}}" },
  { key: "vencimento", body: "Olá, {{nome}}. A mensalidade de {{aluno}} (plano {{plano}}) vence hoje, {{data_vencimento}}. Pague pelo link: {{link_regularizacao}}" },
  { key: "atraso", body: "Olá, {{nome}}. A cobrança de {{aluno}} está em atraso há {{dias_atraso}} dia(s). Regularize pelo link para evitar juros e manter tudo em dia: {{link_regularizacao}}" },
  { key: "graduacao", body: "Parabéns, {{nome}}! {{aluno}} foi graduado(a): {{faixa}}. Continue firme no treino. Osu!" },
];

const somaDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);

/** CPF válido (com dígitos verificadores) para o aluno n. */
function cpf(n: number): string {
  const base = String(100_000_000 + n * 7919).slice(0, 9).split("").map(Number);
  const dv = (nums: number[]) => {
    const soma = nums.reduce((s, v, i) => s + v * (nums.length + 1 - i), 0);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = dv(base);
  const d2 = dv([...base, d1]);
  return [...base, d1, d2].join("");
}

interface Aluno {
  n: number;
  plano: Plano;
  ciclo: Ciclo;
  metodo: (typeof METODOS)[number];
  dia: number;
  entra: string; // data de entrada
  comportamento: "em_dia" | "atrasa_3" | "atrasa_12" | "para_de_pagar";
  menor: boolean;
}

function montarAlunos(): Aluno[] {
  return Array.from({ length: N }, (_, i) => {
    const n = i + 1;
    return {
      n,
      plano: PLANOS[n % 3]!,
      ciclo: CICLOS[Math.floor(n / 3) % 3]!,
      metodo: METODOS[Math.floor(n / 9) % 3]!,
      dia: DIAS[n % 10]!,
      // entradas espalhadas por 6 meses (datas diferentes)
      entra: somaDias("2026-11-10", (n * 37) % 180),
      comportamento: n % 20 === 0 ? "para_de_pagar" : n % 10 === 0 ? "atrasa_12" : n % 7 === 0 || n % 4 === 0 ? "atrasa_3" : "em_dia",
      menor: n % 6 === 0,
    };
  });
}

function rodarAno(totalAlunos = N, dias = 400) {
  const alunosCfg = montarAlunos().slice(0, totalAlunos);
  const bd: Tabelas = { students: [], enrollments: [], charges: [], notificacoes: [], whatsapp_templates: MODELOS.map((m) => ({ ...m, active: true })), plan_prices: [], graduations: [] };
  for (const p of PLANOS) for (const c of CICLOS) bd["plan_prices"]!.push({ plan_id: p, cycle: c, monthly_amount: PRECOS[p][c] });

  const { cliente } = memSupabase(bd, {
    unico: { charges: [["enrollment_id", "due_date"]] },
    aoInserir: (tabela, l) => {
      if (tabela === "charges") {
        const m = bd["enrollments"]!.find((e) => e["id"] === l["enrollment_id"])!;
        l["product_id"] ??= null;
        l["cancelada_por_trava"] ??= false;
        l["enrollments"] = m;
        l["students"] = m["studentRef"];
      }
    },
  });

  // ---- Asaas simulado ----
  const pagamentos: { id: string; value: number; dueDate: string; billingType: string; pixAuto: string | null; criadoEm: string; ref: string }[] = [];
  let hoje = "2026-11-10";
  const asaas = {
    getOrCreateCustomer: async (c: { cpfCnpj: string }) => ({ id: `cus_${c.cpfCnpj}` }),
    createPayment: async (d: Linha) => {
      const id = `pay_${String(pagamentos.length + 1).padStart(6, "0")}`;
      pagamentos.push({ id, value: d["value"], dueDate: d["dueDate"], billingType: d["billingType"], pixAuto: d["pixAutomaticAuthorizationId"] ?? null, criadoEm: hoje, ref: d["externalReference"] });
      return { id, invoiceUrl: `https://asaas.test/i/${id}`, pixQrCode: "qr", pixCopyPaste: "copia" };
    },
    deletePayment: async () => ({}),
  };

  // ---- alunos e matrículas ----
  const porN = new Map<number, { aluno: Aluno; student: Linha; matricula: Linha }>();
  const falhasGeracao: string[] = [];
  let atrasadasGeracao = 0;
  const duplicadas: string[] = [];

  const entrar = async (a: Aluno) => {
    const guardian = a.menor ? { id: `g${a.n}`, full_name: `Responsavel ${a.n} Souza`, phone: `1198888${String(1000 + a.n)}`, email: `resp${a.n}@ex.com`, cpf: cpf(a.n + 500) } : null;
    const student: Linha = {
      id: `s${a.n}`, full_name: `Aluno${a.n} Silva`, cpf: cpf(a.n), email: `aluno${a.n}@ex.com`, phone: `1199999${String(1000 + a.n)}`,
      is_minor: a.menor, status: "ativo", belt: a.n % 5 === 0 ? "azul" : a.n % 3 === 0 ? "branca" : "branca", degree: a.n % 4,
      guardian_students: guardian ? [{ guardians: guardian }] : [],
    };
    bd["students"]!.push(student);
    const matricula: Linha = {
      id: `m${a.n}`, student_id: student["id"], plan_id: a.plano, cycle: a.ciclo, due_day: a.dia, monthly_amount: PRECOS[a.plano][a.ciclo],
      end_date: null, payment_method: a.metodo === "pix_automatico" ? "pix" : a.metodo,
      pix_automatic_authorization_id: a.metodo === "pix_automatico" ? `auth_${a.n}00000000` : null,
      pix_automatic_status: a.metodo === "pix_automatico" ? "aguardando" : null,
      status: "ativa", plans: { name: a.plano }, plan: { name: a.plano }, students: student, studentRef: student,
      guardians: guardian,
    };
    bd["enrollments"]!.push(matricula);
    porN.set(a.n, { aluno: a, student, matricula });
    // 1ª cobrança: primeiro vencimento do dia escolhido, no mínimo 3 dias à frente
    let venc = proximoVencimentoApos(hoje, a.dia);
    if (diasEntre(hoje, venc) < 3) venc = proximoVencimentoApos(somaDias(venc, 2), a.dia);
    await criarCobrancaDaMatricula({ supabase: cliente, asaas: asaas as never }, matricula, venc);
  };

  const quandoPaga = (a: Aluno, c: Linha, indice: number, matricula: Linha): string | null => {
    const v = c["due_date"] as string;
    if (a.metodo === "pix_automatico" && matricula["pix_automatic_status"] === "ativa" && c["pixAuto"]) return v; // debitado no vencimento
    switch (a.comportamento) {
      case "em_dia": return v;
      case "atrasa_3": return somaDias(v, 3);
      case "atrasa_12": return somaDias(v, 12);
      case "para_de_pagar": return indice < 3 ? v : null;
    }
  };

  // ---- relógio ----
  const avisosPorDia: Record<string, number> = {};
  const inicio = "2026-11-10";
  const entradas = new Map<string, Aluno[]>();
  for (const a of alunosCfg) entradas.set(a.entra, [...(entradas.get(a.entra) ?? []), a]);
  const ordemCobranca = new Map<string, number>(); // cobrança -> índice na matrícula

  return (async () => {
    for (let d = 0; d < dias; d++) {
      hoje = somaDias(inicio, d);
      const agora = new Date(`${hoje}T15:00:00Z`); // 12:00 em Brasília

      for (const a of entradas.get(hoje) ?? []) await entrar(a);

      // Pagamentos do dia (Asaas → webhook): marca pago quem paga hoje
      const porMatricula = new Map<string, Linha[]>();
      for (const c of bd["charges"]!) porMatricula.set(c["enrollment_id"], [...(porMatricula.get(c["enrollment_id"]) ?? []), c]);
      for (const [mid, lista] of porMatricula) {
        const { aluno, matricula } = porN.get(Number(mid.slice(1)))!;
        lista.sort((x, y) => (x["due_date"] < y["due_date"] ? -1 : 1));
        lista.forEach((c, i) => {
          ordemCobranca.set(c["id"], i);
          if (c["status"] === "pago" || c["status"] === "cancelado") return;
          const pay = pagamentos.find((p) => p.id === c["asaas_payment_id"]);
          const quando = quandoPaga(aluno, { ...c, pixAuto: pay?.pixAuto }, i, matricula);
          if (quando && quando <= hoje) {
            c["status"] = "pago";
            c["paid_at"] = quando;
            // 1º pagamento do PIX Automático confirma a autorização (2 de cada 3 alunos autorizam no banco)
            if (aluno.metodo === "pix_automatico" && matricula["pix_automatic_status"] === "aguardando" && aluno.n % 3 !== 0) matricula["pix_automatic_status"] = "ativa";
          }
        });
      }
      // Vencidas e situação do aluno
      for (const c of bd["charges"]!) if (c["status"] === "pendente" && c["due_date"] < hoje) c["status"] = "vencido";
      for (const m of bd["enrollments"]!) {
        if (m["status"] !== "ativa") continue;
        const vencidas = bd["charges"]!.filter((c) => c["enrollment_id"] === m["id"] && c["status"] === "vencido");
        const s = m["studentRef"] as Linha;
        s["status"] = vencidas.length > 0 ? "inadimplente" : "ativo";
        // academia cancela a matrícula com mais de 60 dias de atraso
        if (vencidas.length > 0 && diasEntre(vencidas.map((c) => c["due_date"] as string).sort()[0]!, hoje) > 60) {
          m["status"] = "cancelada";
          s["status"] = "inativo";
          for (const c of bd["charges"]!) if (c["enrollment_id"] === m["id"] && (c["status"] === "vencido" || c["status"] === "pendente")) c["status"] = "cancelado";
        }
      }

      const r = await gerarMensalidades({ supabase: cliente, asaas: asaas as never, agora });
      falhasGeracao.push(...r.falhas);
      atrasadasGeracao += r.atrasadas.length;

      const antes = bd["notificacoes"]!.length;
      await gerarAvisos({ supabase: cliente, agora });
      avisosPorDia[hoje] = bd["notificacoes"]!.length - antes;
    }
    return { bd, pagamentos, porN, falhasGeracao, atrasadasGeracao, duplicadas, cliente, alunosCfg, avisosPorDia };
  })();
}

describe("simulação de um ano: 100 alunos, cartão, PIX, PIX Automático, datas e planos diferentes", () => {
  it("roda 400 dias (um ano e mais um pouco) e confere as regras", async () => {
    const t0 = Date.now();
    const s = await rodarAno();
    const { bd, pagamentos, porN, alunosCfg } = s;
    const relatorio: Record<string, unknown> = { segundos: (Date.now() - t0) / 1000 };

    // 1) ninguém ficou sem cobrança, nenhuma falha, nenhuma geração atrasada
    expect(s.falhasGeracao).toEqual([]);
    expect(s.atrasadasGeracao).toBe(0);

    // 2) por matrícula: sem duplicata, um vencimento por mês, dia certo, valor certo, sem cobrança depois de cancelar
    const problemas: string[] = [];
    let totalCobrancas = 0;
    const porSituacao: Record<string, number> = {};
    for (const [n, { aluno, matricula }] of porN) {
      const cs = bd["charges"]!.filter((c) => c["enrollment_id"] === matricula["id"]).sort((a, b) => (a["due_date"] < b["due_date"] ? -1 : 1));
      totalCobrancas += cs.length;
      for (const c of cs) porSituacao[c["status"]] = (porSituacao[c["status"]] ?? 0) + 1;
      const datas = cs.map((c) => c["due_date"] as string);
      if (new Set(datas).size !== datas.length) problemas.push(`aluno ${n}: vencimento duplicado`);
      cs.forEach((c, i) => {
        const [y, m, d] = (c["due_date"] as string).split("-").map(Number) as [number, number, number];
        const ultimoDia = new Date(Date.UTC(y, m, 0)).getUTCDate();
        if (d !== Math.min(aluno.dia, ultimoDia)) problemas.push(`aluno ${n}: dia ${d} em vez de ${aluno.dia} (${c["due_date"]})`);
        if (i > 0) {
          const ant = datas[i - 1]!.split("-").map(Number) as [number, number, number];
          const mesesEntre = (y * 12 + m) - (ant[0] * 12 + ant[1]);
          if (mesesEntre !== 1) problemas.push(`aluno ${n}: pulou ${mesesEntre - 1} mês(es) antes de ${c["due_date"]}`);
        }
        // valor: do ciclo dentro do ciclo (semestral 6, anual 12), mensal do plano depois
        const duracao = aluno.ciclo === "mensal" ? 0 : aluno.ciclo === "semestral" ? 6 : 12;
        const esperado = duracao && i < duracao ? PRECOS[aluno.plano][aluno.ciclo] : PRECOS[aluno.plano].mensal;
        if (Number(c["amount"]) !== esperado) problemas.push(`aluno ${n}: cobrança ${i + 1} com R$ ${c["amount"]} em vez de R$ ${esperado}`);
      });
      if (matricula["status"] === "cancelada") {
        const aposCancel = cs.filter((c) => c["status"] === "pendente");
        if (aposCancel.length) problemas.push(`aluno ${n}: matrícula cancelada com cobrança pendente`);
      }
    }
    expect(problemas).toEqual([]);

    // 3) Asaas: forma de cobrança por método; PIX Automático só dentro da janela de 10 dias
    const porMetodo: Record<string, { cobrancas: number; billing: Record<string, number> }> = {};
    for (const p of pagamentos) {
      const n = Number(p.ref.split(":")[0]!.slice(1));
      const { aluno } = porN.get(n)!;
      const k = aluno.metodo;
      porMetodo[k] ??= { cobrancas: 0, billing: {} };
      porMetodo[k]!.cobrancas++;
      porMetodo[k]!.billing[p.billingType] = (porMetodo[k]!.billing[p.billingType] ?? 0) + 1;
      if (aluno.metodo === "cartao_credito") expect(p.billingType).toBe("UNDEFINED");
      else expect(p.billingType).toBe("PIX");
      if (p.pixAuto) expect(diasEntre(p.criadoEm, p.dueDate)).toBeLessThanOrEqual(10);
    }
    const comAutorizacao = pagamentos.filter((p) => p.pixAuto).length;

    // 4) avisos: sem duplicata, nada para cancelado/pago, menor vai ao responsável
    const chaves = bd["notificacoes"]!.map((x) => x["chave"]);
    expect(new Set(chaves).size).toBe(chaves.length);
    const porTipo: Record<string, number> = {};
    for (const x of bd["notificacoes"]!) {
      const k = `${x["tipo"]}/${x["canal"]}/${x["status"]}`;
      porTipo[k] = (porTipo[k] ?? 0) + 1;
    }
    const wa = bd["notificacoes"]!.filter((x) => x["canal"] === "whatsapp");
    for (const x of wa) {
      expect(String(x["texto"])).not.toContain("{{");
      if (x["tipo"] !== "graduacao") expect(String(x["texto"])).toContain("https://asaas.test/i/");
    }
    const aoResp = wa.filter((x) => x["destinatario_tipo"] === "responsavel").length;
    const menoresComAviso = new Set(wa.filter((x) => x["destinatario_tipo"] === "responsavel").map((x) => x["student_id"]));
    for (const id of menoresComAviso) expect(porN.get(Number(String(id).slice(1)))!.aluno.menor).toBe(true);
    // pago nunca recebe atraso depois de pago (confere: cada aviso de atraso refere cobrança que estava vencida)
    const atrasoSemVencida = bd["notificacoes"]!.filter((x) => x["tipo"] === "atraso" && x["charge_id"]).filter((x) => {
      const c = bd["charges"]!.find((cc) => cc["id"] === x["charge_id"]);
      return !c || (c["status"] === "pago" && (c["paid_at"] as string) < String(x["criado_em"] ?? "0000"));
    });
    expect(atrasoSemVencida.length).toBe(0);

    // 5) dinheiro
    const soma = (f: (c: Linha) => boolean) => Math.round(bd["charges"]!.filter(f).reduce((s, c) => s + Number(c["amount"]), 0) * 100) / 100;
    const recebido = soma((c) => c["status"] === "pago");
    const emAberto = soma((c) => c["status"] === "vencido" || c["status"] === "pendente");
    const cancelado = soma((c) => c["status"] === "cancelado");
    const situacoes: Record<string, number> = {};
    for (const m of bd["enrollments"]!) situacoes[m["status"]] = (situacoes[m["status"]] ?? 0) + 1;
    const alunosStatus: Record<string, number> = {};
    for (const x of bd["students"]!) alunosStatus[x["status"]] = (alunosStatus[x["status"]] ?? 0) + 1;
    const renovados = bd["enrollments"]!.filter((m) => m["cycle"] === "mensal" && alunosCfg.find((a) => `m${a.n}` === m["id"])!.ciclo !== "mensal").length;

    Object.assign(relatorio, {
      alunos: bd["students"]!.length,
      matriculas: situacoes,
      alunosPorSituacao: alunosStatus,
      cobrancasGeradas: totalCobrancas,
      cobrancasPorSituacao: porSituacao,
      cobrancasNoAsaas: pagamentos.length,
      porMetodo,
      cobrancasComPixAutomatico: comAutorizacao,
      recebido, emAberto, cancelado,
      semestraisEAnuaisRenovadosComoMensal: renovados,
      avisos: porTipo,
      avisosAoResponsavel: aoResp,
      menoresComAviso: menoresComAviso.size,
    });

    // ---- graduação em massa dos 100, após o ano ----
    const ordemFaixa = ["branca", "azul", "roxa", "marrom", "preta"];
    const linhas = bd["students"]!.map((st, i) => {
      const atual = st["belt"] as string;
      const grau = st["degree"] as number;
      if (i % 11 === 0) return { studentId: st["id"], belt: atual as never, degree: grau }; // igual: deve recusar
      if (i % 13 === 0) return { studentId: st["id"], belt: "branca" as never, degree: 0 }; // retrocesso (ou igual)
      if (i % 5 === 0) return { studentId: st["id"], belt: ordemFaixa[Math.min(ordemFaixa.indexOf(atual) + 1, 4)] as never, degree: 0 }; // nova faixa
      return { studentId: st["id"], belt: atual as never, degree: Math.min(grau + 1, 4) }; // novo grau
    });
    linhas.push({ studentId: "s_inexistente", belt: "azul" as never, degree: 0 });
    const antesGrad = bd["notificacoes"]!.length;
    const { resultados } = await graduarEmLote({ supabase: s.cliente, linhas, dataISO: "2027-11-09", awardedBy: "admin-1", permitirRetrocesso: false, agora: new Date("2027-11-10T15:00:00Z") });
    const g: Record<string, number> = {};
    for (const r of resultados) g[r.status + (r.motivo ? `:${r.motivo}` : "")] = (g[r.status + (r.motivo ? `:${r.motivo}` : "")] ?? 0) + 1;
    expect(resultados).toHaveLength(linhas.length);
    // isolamento: falha de um não parou os outros; só os "graduado" viraram histórico e faixa nova
    const graduados = resultados.filter((r) => r.status === "graduado");
    expect(bd["graduations"]!.length).toBe(graduados.length);
    for (const r of graduados) {
      const st = bd["students"]!.find((x) => x["id"] === r.studentId)!;
      expect(r.para).toBeTruthy();
      expect(st["belt"]).toBeTruthy();
    }
    expect(resultados.find((r) => r.studentId === "s_inexistente")!.status).toBe("erro");
    Object.assign(relatorio, { graduacaoEmMassa: g, avisosDeGraduacaoCriados: bd["notificacoes"]!.length - antesGrad });

    const arquivo = process.env["RELATORIO_SIM"];
    if (arquivo) writeFileSync(arquivo, JSON.stringify(relatorio, null, 2));
    process.stdout.write(`\n=== RELATORIO SIMULACAO ===\n${JSON.stringify(relatorio, null, 2)}\n`);
  }, 180_000);

  it("130 alunos ativos: todos recebem a mensalidade (antes só as 100 primeiras)", async () => {
    // reaproveita a simulação com 130 alunos que entram todos no primeiro dia, por 45 dias
    const bd: Tabelas = { enrollments: [], charges: [], plan_prices: [{ plan_id: "Guerreiro", cycle: "mensal", monthly_amount: 130 }] };
    const { cliente } = memSupabase(bd, { unico: { charges: [["enrollment_id", "due_date"]] } });
    for (let i = 1; i <= 130; i++) {
      const aluno = { full_name: `A${i}`, cpf: cpf(i), email: null, phone: null };
      bd["enrollments"]!.push({ id: `m${i}`, student_id: `s${i}`, plan_id: "Guerreiro", cycle: "mensal", due_day: 10, monthly_amount: 130, end_date: null, payment_method: "pix", pix_automatic_authorization_id: null, pix_automatic_status: null, status: "ativa", plans: { name: "Guerreiro" }, students: aluno, guardians: null });
      bd["charges"]!.push({ id: `c${i}`, enrollment_id: `m${i}`, due_date: "2026-11-10", product_id: null, cancelada_por_trava: false, status: "pago" });
    }
    const criadas: string[] = [];
    const asaas = {
      getOrCreateCustomer: async () => ({ id: "cus" }),
      createPayment: async (d: Linha) => { criadas.push(d["externalReference"]); return { id: `p${criadas.length}`, invoiceUrl: "u", pixQrCode: null, pixCopyPaste: null }; },
      deletePayment: async () => ({}),
    };
    const r = await gerarMensalidades({ supabase: cliente, asaas: asaas as never, agora: new Date("2026-11-30T15:00:00Z") });
    expect(r.geradas).toBe(130);
    expect(new Set(criadas).size).toBe(130);
  });
});
