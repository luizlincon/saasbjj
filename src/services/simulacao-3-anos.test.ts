import { describe, expect, it, vi } from "vitest";
import { writeFileSync } from "node:fs";
import { memSupabase, type Linha, type Tabelas } from "@/test/mem-supabase";
import { criarCobrancaDaMatricula, gerarMensalidades } from "@/services/mensalidades/gerar.server";
import { gerarAvisos } from "@/services/avisos/gerar.server";
import { graduarEmLote } from "@/services/graduacao-lote.server";
import { aplicarReajuste } from "@/services/reajuste.server";
import { baixarCobrancaManual } from "@/services/baixa-manual.server";
import { destravarMatricula, travarMatricula } from "@/services/matricula-trava.server";
import { diasEntre, proximoVencimentoApos } from "@/lib/mensalidades";

vi.mock("@/services/regra-atraso.server", () => ({ carregarRegraAtraso: async () => ({ multa: 2, juros: 1 }) }));

/**
 * SIMULAÇÃO DE 3 ANOS com 250 alunos (190 adultos + 60 crianças com 30 responsáveis), usando o código real de mensalidades,
 * avisos, baixa manual, travar/destravar matrícula, reajuste de preços e graduação em massa, sobre um banco em memória.
 * Nenhum dado real, nenhuma cobrança real.
 */

const PRECOS: Record<string, Record<string, number>> = {
  Guerreiro: { mensal: 130, semestral: 120, anual: 110 },
  Competidor: { mensal: 150, semestral: 145, anual: 130 },
  Elite: { mensal: 220, semestral: 210, anual: 190 },
};
const PLANOS = ["Guerreiro", "Competidor", "Elite"];
const CICLOS = ["mensal", "semestral", "anual"];
const METODOS = ["pix", "pix_automatico", "cartao_credito"] as const;
const DIAS = [1, 5, 8, 10, 15, 20, 25, 28, 30, 31];
const N = 250;
const INICIO = "2026-11-10";
const DIAS_TOTAIS = 3 * 365 + 40;

const MODELOS = ["lembrete_vespera", "vencimento", "atraso", "graduacao"].map((key) => ({
  key,
  active: true,
  body: key === "graduacao" ? "Parabéns, {{nome}}! {{aluno}} foi graduado(a): {{faixa}}." : "Olá, {{nome}}. {{aluno}} ({{plano}}) {{data_vencimento}} {{dias_atraso}} {{link_regularizacao}}",
}));

const somaDias = (iso: string, d: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86_400_000).toISOString().slice(0, 10);
const r2 = (v: number) => Math.round(v * 100) / 100;

function cpf(n: number): string {
  const base = String(100_000_000 + n * 7919).slice(0, 9).split("").map(Number);
  const dv = (nums: number[]) => {
    const soma = nums.reduce((s, v, i) => s + v * (nums.length + 1 - i), 0);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  const d1 = dv(base);
  return [...base, d1, dv([...base, d1])].join("");
}

interface Aluno {
  n: number;
  plano: string;
  ciclo: string;
  metodo: (typeof METODOS)[number];
  dia: number;
  entra: string;
  comportamento: "em_dia" | "atrasa_3" | "atrasa_12" | "para_de_pagar";
  crianca: boolean;
  responsavel: number | null; // n do responsável (1..30)
  caixa: boolean;
  cancela: number | null; // dias após a entrada
  reativa: boolean;
  tranca: boolean;
  trocaPlano: boolean;
}

function montar(): Aluno[] {
  return Array.from({ length: N }, (_, i) => {
    const n = i + 1;
    const crianca = n > 190;
    const filho = n - 190; // 1..60
    const resp = crianca ? Math.ceil(filho / 2) : null; // 30 responsáveis, 2 filhos cada
    const voluntario = n % 9 === 0 && !crianca;
    return {
      n,
      plano: PLANOS[n % 3]!,
      ciclo: CICLOS[Math.floor(n / 3) % 3]!,
      metodo: METODOS[Math.floor(n / 9) % 3]!,
      // irmãos pagam no mesmo dia do mesmo responsável
      dia: DIAS[(crianca ? resp! : n) % 10]!,
      entra: somaDias(INICIO, crianca ? (resp! * 11) % 120 : (n * 53) % 540),
      comportamento: n % 25 === 0 ? "para_de_pagar" : n % 10 === 0 ? "atrasa_12" : n % 7 === 0 || n % 4 === 0 ? "atrasa_3" : "em_dia",
      crianca,
      responsavel: resp,
      caixa: n % 10 === 3,
      cancela: voluntario ? 150 + (n % 10) * 30 : null,
      reativa: voluntario && n % 18 === 0,
      tranca: !voluntario && n % 13 === 0 && n % 25 !== 0,
      trocaPlano: !voluntario && n % 11 === 0 && n % 3 !== 2 && n % 13 !== 0 && n % 25 !== 0,
    };
  });
}

async function rodar() {
  const alunos = montar();
  const bd: Tabelas = {
    students: [], enrollments: [], charges: [], notificacoes: [], graduations: [], matricula_travas: [], plan_price_changes: [],
    whatsapp_templates: MODELOS.map((m) => ({ ...m })),
    plan_prices: PLANOS.flatMap((p) => CICLOS.map((c) => ({ id: `pp_${p}_${c}`, plan_id: p, cycle: c, months: c === "mensal" ? 1 : c === "semestral" ? 6 : 12, monthly_amount: PRECOS[p]![c], total_amount: 0, active: true, plans: { name: p } }))),
  };
  let hoje = INICIO;
  const { cliente } = memSupabase(bd, {
    // índice parcial da produção: só vale para cobrança que não foi cancelada
    unico: { charges: [{ cols: ["enrollment_id", "due_date"], onde: (l) => l["product_id"] == null && l["status"] !== "cancelado" }] },
    aoInserir: (tabela, l) => {
      if (tabela === "charges") {
        const m = bd["enrollments"]!.find((e) => e["id"] === l["enrollment_id"])!;
        l["product_id"] ??= null;
        l["cancelada_por_trava"] ??= false;
        l["enrollments"] = m;
        l["students"] = m["studentRef"];
        l["criado_dia"] = hoje;
      }
      if (tabela === "notificacoes") l["criado_dia"] = hoje;
    },
  });

  // ---- Asaas simulado ----
  const clientes = new Set<string>();
  const pagamentos = new Map<string, { value: number; dueDate: string; billingType: string; pixAuto: string | null; criadoEm: string }>();
  let cancelamentosNoAsaas = 0;
  let baixasEmDinheiro = 0;
  const asaas = {
    getOrCreateCustomer: async (c: { cpfCnpj: string }) => {
      clientes.add(c.cpfCnpj);
      return { id: `cus_${c.cpfCnpj}` };
    },
    createPayment: async (d: Linha) => {
      const id = `pay_${String(pagamentos.size + 1).padStart(6, "0")}`;
      pagamentos.set(id, { value: d["value"], dueDate: d["dueDate"], billingType: d["billingType"], pixAuto: d["pixAutomaticAuthorizationId"] ?? null, criadoEm: hoje });
      return { id, invoiceUrl: `https://asaas.test/i/${id}`, pixQrCode: "qr", pixCopyPaste: "copia" };
    },
    deletePayment: async () => {
      cancelamentosNoAsaas++;
      return {};
    },
    receiveInCash: async () => {
      baixasEmDinheiro++;
      return {};
    },
  };

  const porN = new Map<number, Aluno>();
  const eventos: { n: number; tipo: string; dia: string }[] = [];
  const ev = (n: number, tipo: string) => eventos.push({ n, tipo, dia: hoje });
  const marcarPago = (c: Linha, quando: string) => {
    c["status"] = "pago";
    c["paid_at"] = quando;
  };

  const novaMatricula = async (a: Aluno, id: string) => {
    const student = bd["students"]!.find((s) => s["id"] === `s${a.n}`)!;
    const resp = a.responsavel ? { id: `g${a.responsavel}`, full_name: `Responsavel ${a.responsavel} Souza`, phone: `1198888${String(1000 + a.responsavel)}`, email: `resp${a.responsavel}@ex.com`, cpf: cpf(a.responsavel + 600) } : null;
    const m: Linha = {
      id, student_id: student["id"], plan_id: a.plano, cycle: a.ciclo, due_day: a.dia, monthly_amount: bd["plan_prices"]!.find((p) => p["plan_id"] === a.plano && p["cycle"] === a.ciclo)!["monthly_amount"],
      end_date: null, payment_method: a.metodo === "pix_automatico" ? "pix" : a.metodo,
      pix_automatic_authorization_id: a.metodo === "pix_automatico" ? `auth_${a.n}00000000` : null,
      pix_automatic_status: a.metodo === "pix_automatico" ? "aguardando" : null,
      status: "ativa", plans: { name: a.plano }, plan: { name: a.plano }, students: student, studentRef: student, guardians: resp,
    };
    bd["enrollments"]!.push(m);
    let venc = proximoVencimentoApos(hoje, a.dia);
    if (diasEntre(hoje, venc) < 3) venc = proximoVencimentoApos(somaDias(venc, 2), a.dia);
    await criarCobrancaDaMatricula({ supabase: cliente, asaas: asaas as never }, m, venc);
    return m;
  };

  const entrar = async (a: Aluno) => {
    const resp = a.responsavel ? { guardians: { id: `g${a.responsavel}`, full_name: `Responsavel ${a.responsavel} Souza`, phone: `1198888${String(1000 + a.responsavel)}`, email: `resp${a.responsavel}@ex.com` } } : null;
    bd["students"]!.push({
      id: `s${a.n}`, full_name: `${a.crianca ? "Crianca" : "Aluno"}${a.n} Silva`, cpf: a.crianca ? null : cpf(a.n), email: a.crianca ? null : `aluno${a.n}@ex.com`,
      phone: a.crianca ? null : `1199999${String(1000 + a.n)}`, is_minor: a.crianca, status: "ativo",
      belt: a.crianca ? "cinza" : "branca", degree: a.n % 3, guardian_students: resp ? [resp] : [],
    });
    await novaMatricula(a, `m${a.n}`);
    ev(a.n, "matricula");
  };

  const matriculaAtiva = (n: number) => bd["enrollments"]!.filter((m) => m["student_id"] === `s${n}`).at(-1)!;
  const paraDia = new Map<string, Aluno[]>();
  const agenda = (dia: string, a: Aluno) => paraDia.set(dia, [...(paraDia.get(dia) ?? []), a]);
  for (const a of alunos) {
    porN.set(a.n, a);
    agenda(a.entra, a);
  }

  const saude = async () => ({ is_regular: true });
  const quandoPaga = (a: Aluno, c: Linha, i: number, m: Linha): string | null => {
    const v = c["due_date"] as string;
    const pay = pagamentos.get(c["asaas_payment_id"]);
    if (a.metodo === "pix_automatico" && m["pix_automatic_status"] === "ativa" && pay?.pixAuto) return v;
    if (a.caixa) return somaDias(v, 2);
    switch (a.comportamento) {
      case "em_dia": return v;
      case "atrasa_3": return somaDias(v, 3);
      case "atrasa_12": return somaDias(v, 12);
      case "para_de_pagar": return i < 4 ? v : null;
    }
  };

  const reajustes = ["2027-11-10", "2028-11-09"];
  const snapshotReajuste: { dia: string; antes: Map<string, number>; valores: Map<string, number> }[] = [];
  const graduacoes: Record<string, number>[] = [];
  const trocas: { n: number; dia: string; valor: number; mid: string; ciclo: string }[] = [];
  const travas: { n: number; de: string; ate: string | null; mid: string }[] = [];
  const cancelamentos: { n: number; dia: string; mid: string }[] = [];
  const falhas: string[] = [];
  let atrasadas = 0;
  const atrasadasIds = new Map<string, string>();

  for (let d = 0; d < DIAS_TOTAIS; d++) {
    hoje = somaDias(INICIO, d);
    const agora = new Date(`${hoje}T15:00:00Z`);

    for (const a of paraDia.get(hoje) ?? []) {
      if (!bd["students"]!.some((s) => s["id"] === `s${a.n}`)) {
        await entrar(a);
        if (a.cancela !== null) agenda(somaDias(hoje, a.cancela), { ...a, cancela: -1 } as Aluno);
        if (a.tranca) agenda(somaDias(hoje, 240), { ...a, tranca: true, entra: "travar" } as Aluno);
        if (a.trocaPlano) agenda(somaDias(hoje, 260), { ...a, entra: "trocar" } as Aluno);
      } else if (a.cancela === -1) {
        // cancelamento voluntário: encerra a matrícula e as cobranças em aberto
        const m = matriculaAtiva(a.n);
        const aberto = bd["charges"]!.filter((c) => c["enrollment_id"] === m["id"] && (c["status"] === "pendente" || c["status"] === "vencido"));
        for (const c of aberto) {
          c["status"] = "cancelado";
          await asaas.deletePayment();
        }
        m["status"] = "cancelada";
        (m["studentRef"] as Linha)["status"] = "inativo";
        cancelamentos.push({ n: a.n, dia: hoje, mid: String(m["id"]) });
        ev(a.n, "cancelou");
        const orig = porN.get(a.n)!;
        if (orig.reativa) agenda(somaDias(hoje, 180), { ...orig, entra: "reativar", cancela: null } as Aluno);
      } else if (a.entra === "reativar") {
        (bd["students"]!.find((s) => s["id"] === `s${a.n}`)!)["status"] = "ativo";
        const m = await novaMatricula(porN.get(a.n)!, `m${a.n}b`);
        ev(a.n, "reativou");
        void m;
      } else if (a.entra === "travar") {
        const m = matriculaAtiva(a.n);
        if (m["status"] === "ativa") {
          await travarMatricula({ enrollmentId: String(m["id"]), vencidas: "manter", usuarioId: "adm" }, { supabase: cliente, asaas: asaas as never, hoje });
          travas.push({ n: a.n, de: hoje, ate: null, mid: String(m["id"]) });
          ev(a.n, "trancou");
          agenda(somaDias(hoje, 90), { ...a, entra: "destravar" } as Aluno);
        }
      } else if (a.entra === "destravar") {
        const m = matriculaAtiva(a.n);
        if (m["status"] === "suspensa") {
          await destravarMatricula({ enrollmentId: String(m["id"]), usuarioId: "adm" }, { supabase: cliente, asaas: asaas as never, hoje, saude });
          travas.find((t) => t.mid === m["id"] && t.ate === null)!.ate = hoje;
          ev(a.n, "destrancou");
        }
      } else if (a.entra === "trocar") {
        const m = matriculaAtiva(a.n);
        if (m["status"] === "ativa") {
          const novoPlano = PLANOS[PLANOS.indexOf(String(m["plan_id"])) + 1] ?? String(m["plan_id"]);
          const preco = bd["plan_prices"]!.find((p) => p["plan_id"] === novoPlano && p["cycle"] === m["cycle"])!["monthly_amount"];
          Object.assign(m, { plan_id: novoPlano, monthly_amount: preco, plans: { name: novoPlano }, plan: { name: novoPlano } });
          trocas.push({ n: a.n, dia: hoje, valor: Number(preco), mid: String(m["id"]), ciclo: String(m["cycle"]) });
          ev(a.n, "trocou_plano");
        }
      }
    }

    // reajuste anual de preços (+6%), aplicado também às matrículas
    if (reajustes.includes(hoje)) {
      const antes = new Map(bd["charges"]!.map((c) => [String(c["id"]), Number(c["amount"])]));
      const valores = new Map(bd["enrollments"]!.map((m) => [String(m["id"]), Number(m["monthly_amount"])]));
      await aplicarReajuste({ supabase: cliente, pedido: { planIds: null, ciclos: ["mensal", "semestral", "anual"], modo: "percentual", quantia: 6 }, aplicarAosAlunos: true, usuarioId: "adm" });
      snapshotReajuste.push({ dia: hoje, antes, valores });
    }

    // pagamentos do dia
    const porMatricula = new Map<string, Linha[]>();
    for (const c of bd["charges"]!) porMatricula.set(c["enrollment_id"], [...(porMatricula.get(c["enrollment_id"]) ?? []), c]);
    for (const [mid, lista] of porMatricula) {
      const m = bd["enrollments"]!.find((e) => e["id"] === mid)!;
      const a = porN.get(Number(String(m["student_id"]).slice(1)))!;
      lista.sort((x, y) => (x["due_date"] < y["due_date"] ? -1 : 1));
      for (const [i, c] of lista.entries()) {
        if (c["status"] === "pago" || c["status"] === "cancelado") continue;
        const quando = quandoPaga(a, c, i, m);
        if (!quando || quando > hoje) continue;
        if (a.caixa) {
          await baixarCobrancaManual({ chargeId: String(c["id"]), forma: "dinheiro", pagoEm: quando, usuarioId: "adm" }, {
            supabase: cliente, asaas: asaas as never, agora,
            ativar: async (id) => marcarPago(bd["charges"]!.find((x) => x["id"] === id)!, quando),
          });
          // baixarCobrancaManual grava a forma de pagamento; a ativação marca como pago
        } else {
          marcarPago(c, quando);
        }
        if (a.metodo === "pix_automatico" && m["pix_automatic_status"] === "aguardando" && a.n % 3 !== 0) m["pix_automatic_status"] = "ativa";
      }
    }

    // vencidas, situação do aluno e cancelamento da academia (60 dias de atraso)
    for (const c of bd["charges"]!) if (c["status"] === "pendente" && c["due_date"] < hoje) c["status"] = "vencido";
    for (const m of bd["enrollments"]!) {
      if (m["status"] !== "ativa") continue;
      const venc = bd["charges"]!.filter((c) => c["enrollment_id"] === m["id"] && c["status"] === "vencido");
      const s = m["studentRef"] as Linha;
      s["status"] = venc.length > 0 ? "inadimplente" : "ativo";
      if (venc.length > 0 && diasEntre(venc.map((c) => c["due_date"] as string).sort()[0]!, hoje) > 60) {
        m["status"] = "cancelada";
        s["status"] = "inativo";
        for (const c of bd["charges"]!) if (c["enrollment_id"] === m["id"] && (c["status"] === "vencido" || c["status"] === "pendente")) c["status"] = "cancelado";
        cancelamentos.push({ n: Number(String(m["student_id"]).slice(1)), dia: hoje, mid: String(m["id"]) });
      }
    }

    const r = await gerarMensalidades({ supabase: cliente, asaas: asaas as never, agora });
    falhas.push(...r.falhas);
    atrasadas += r.atrasadas.length;
    for (const id of r.atrasadas) if (!atrasadasIds.has(id)) atrasadasIds.set(id, hoje);
    await gerarAvisos({ supabase: cliente, agora });

    // graduação em massa a cada 20/12
    if (hoje.endsWith("-12-20")) {
      const linhas = bd["students"]!.filter((s) => s["status"] !== "inativo").map((s) => {
        const grau = Number(s["degree"]);
        return grau < 4 ? { studentId: s["id"], belt: s["belt"], degree: grau + 1 } : { studentId: s["id"], belt: s["belt"] === "branca" ? "azul" : s["belt"] === "azul" ? "roxa" : s["belt"], degree: 0 };
      });
      const { resultados } = await graduarEmLote({ supabase: cliente, linhas: linhas as never, dataISO: hoje, awardedBy: "adm", permitirRetrocesso: false, agora });
      const g: Record<string, number> = {};
      for (const x of resultados) g[x.status] = (g[x.status] ?? 0) + 1;
      graduacoes.push(g);
    }
  }
  return { bd, alunos, pagamentos, clientes, eventos, snapshotReajuste, graduacoes, trocas, travas, cancelamentos, falhas, atrasadas, atrasadasIds, cancelamentosNoAsaas, baixasEmDinheiro };
}

describe("simulação de 3 anos: 250 alunos, dependentes, plano, reajuste, trancamento, cancelamento", () => {
  it("roda 3 anos e confere as regras", async () => {
    const t0 = Date.now();
    const s = await rodar();
    const { bd } = s;
    const rel: Record<string, unknown> = { segundos: (Date.now() - t0) / 1000 };
    const problemas: string[] = [];

    expect(s.falhas).toEqual([]);
    if (s.atrasadas) {
      const amostra = [...s.atrasadasIds.entries()].slice(0, 12).map(([id, dia]) => {
        const m = bd["enrollments"]!.find((e) => e["id"] === id)!;
        const cs = bd["charges"]!.filter((c) => c["enrollment_id"] === id).sort((x, y) => (x["due_date"] < y["due_date"] ? -1 : 1));
        const a = s.alunos.find((x) => `s${x.n}` === m["student_id"])!;
        return `${id} 1ª vez em ${dia} ciclo=${a.ciclo} metodo=${a.metodo} dia=${a.dia} status=${m["status"]} ult=${cs.at(-1)?.["due_date"]}(${cs.at(-1)?.["status"]}/trava=${cs.at(-1)?.["cancelada_por_trava"]}) n=${cs.length} eventos=${s.eventos.filter((e) => e.n === a.n).map((e) => e.tipo + "@" + e.dia).join(",")}`;
      });
      process.stdout.write(["", `ATRASADAS (${s.atrasadasIds.size} matriculas, ${s.atrasadas} ocorrencias):`, ...amostra, ""].join(String.fromCharCode(10)));
    }

    // matrículas e cobranças
    const matriculas = bd["enrollments"]!;
    const porSit: Record<string, number> = {};
    for (const m of matriculas) porSit[m["status"]] = (porSit[m["status"]] ?? 0) + 1;
    const cobr = bd["charges"]!;
    const sit: Record<string, number> = {};
    for (const c of cobr) sit[c["status"]] = (sit[c["status"]] ?? 0) + 1;

    // 1) sem duplicata; um vencimento por mês; sem lacuna (exceto matrícula travada); dia certo
    for (const m of matriculas) {
      const a = s.alunos.find((x) => `s${x.n}` === m["student_id"])!;
      const trava = s.travas.some((t) => t.mid === m["id"]);
      const cs = cobr.filter((c) => c["enrollment_id"] === m["id"] && !c["cancelada_por_trava"]).sort((x, y) => (x["due_date"] < y["due_date"] ? -1 : 1));
      const datas = cs.map((c) => c["due_date"] as string);
      if (new Set(datas).size !== datas.length) problemas.push(`${m["id"]}: vencimento duplicado`);
      cs.forEach((c, i) => {
        const [y, mm, dd] = (c["due_date"] as string).split("-").map(Number) as [number, number, number];
        if (dd !== Math.min(a.dia, new Date(Date.UTC(y, mm, 0)).getUTCDate())) problemas.push(`${m["id"]}: dia ${dd} em vez de ${a.dia}`);
        if (i > 0 && !trava) {
          const ant = datas[i - 1]!.split("-").map(Number) as [number, number, number];
          if (y * 12 + mm - (ant[0] * 12 + ant[1]) !== 1) problemas.push(`${m["id"]}: lacuna antes de ${c["due_date"]}`);
        }
      });
    }

    // 2) nada é criado depois de cancelar, nem durante o trancamento; e volta a cobrar ao destrancar
    for (const c of s.cancelamentos) {
      const depois = cobr.filter((x) => x["enrollment_id"] === c.mid && x["criado_dia"] > c.dia);
      if (depois.length) problemas.push(`${c.mid}: ${depois.length} cobrança(s) criada(s) depois de cancelar`);
    }
    for (const t of s.travas) {
      const durante = cobr.filter((x) => x["enrollment_id"] === t.mid && x["criado_dia"] > t.de && (t.ate ? x["criado_dia"] < t.ate : true));
      if (durante.length) problemas.push(`${t.mid}: cobrança criada durante o trancamento`);
      const ate = t.ate;
      if (ate && !cobr.some((x) => x["enrollment_id"] === t.mid && x["criado_dia"] >= ate && !x["cancelada_por_trava"])) problemas.push(`${t.mid}: não voltou a cobrar ao destrancar`);
    }

    // 3) reajuste: cobranças já geradas não mudam; a 1ª nova de quem é mensal sobe exatamente 6%
    let conferidasReajuste = 0;
    for (const snap of s.snapshotReajuste) {
      for (const [id, valor] of snap.antes) {
        const c = cobr.find((x) => x["id"] === id)!;
        if (Number(c["amount"]) !== valor) problemas.push(`cobrança ${id}: valor mudou depois do reajuste`);
      }
      for (const m of matriculas) {
        const trocou = s.trocas.some((t) => t.mid === m["id"]);
        const a = s.alunos.find((x) => `s${x.n}` === m["student_id"])!;
        if (a.ciclo !== "mensal" || trocou || !snap.valores.has(String(m["id"]))) continue;
        const primeira = cobr.filter((x) => x["enrollment_id"] === m["id"] && x["criado_dia"] >= snap.dia && !x["cancelada_por_trava"]).sort((x, y) => (x["due_date"] < y["due_date"] ? -1 : 1))[0];
        if (!primeira || m["status"] === "suspensa") continue;
        const antes = snap.valores.get(String(m["id"]))!;
        const prox = s.snapshotReajuste[s.snapshotReajuste.indexOf(snap) + 1];
        if (prox && primeira["criado_dia"] >= prox.dia) continue;
        if (Number(primeira["amount"]) !== r2(antes * 1.06)) problemas.push(`${m["id"]}: 1ª cobrança após reajuste R$ ${primeira["amount"]} em vez de R$ ${r2(antes * 1.06)}`);
        conferidasReajuste++;
      }
    }

    // 4) troca de plano: a primeira cobrança nova já vem com o valor do plano novo
    let trocasOk = 0;
    for (const t of s.trocas) {
      const primeira = cobr.filter((x) => x["enrollment_id"] === t.mid && x["criado_dia"] >= t.dia && !x["cancelada_por_trava"]).sort((x, y) => (x["due_date"] < y["due_date"] ? -1 : 1))[0];
      // Em semestral/anual as parcelas já nasceram com o preço antigo (limitação medida abaixo); aqui só o ciclo mensal.
      if (!primeira || t.ciclo !== "mensal") continue;
      // se houve reajuste entre a troca e a criação da cobrança, o valor esperado já é outro
      if (s.snapshotReajuste.some((x) => x.dia >= t.dia && x.dia <= primeira["criado_dia"])) continue;
      if (Number(primeira["amount"]) !== t.valor) problemas.push(`${t.mid}: depois de trocar de plano (${t.dia}) cobrou R$ ${primeira["amount"]} em vez de R$ ${t.valor} [vencimento ${primeira["due_date"]}, criada em ${primeira["criado_dia"]}, reajustes ${s.snapshotReajuste.map((x) => x.dia).join("/")}, ciclo atual ${bd["enrollments"]!.find((e) => e["id"] === t.mid)!["cycle"]}]`);
      else trocasOk++;
    }

    // 4b) limitação conhecida: troca de plano NÃO atualiza parcelas já geradas (semestral/anual são geradas com antecedência)
    const trocasComParcelasAntigas = s.trocas.filter((t) => cobr.some((x) => x["enrollment_id"] === t.mid && x["criado_dia"] < t.dia && x["due_date"] >= t.dia && x["status"] !== "cancelado" && Number(x["amount"]) !== t.valor)).length;

    // 5) dependentes: aviso de criança sempre vai ao responsável; irmãos dividem o mesmo cliente no Asaas
    const wa = bd["notificacoes"]!.filter((x) => x["canal"] === "whatsapp");
    const idsCriancas = new Set(s.alunos.filter((a) => a.crianca).map((a) => `s${a.n}`));
    const avisoCriancaAoProprio = wa.filter((x) => idsCriancas.has(String(x["student_id"])) && x["destinatario_tipo"] !== "responsavel");
    if (avisoCriancaAoProprio.length) problemas.push(`${avisoCriancaAoProprio.length} aviso(s) de criança foram para a própria criança`);
    const comResp = new Set(s.alunos.filter((a) => a.crianca).map((a) => a.responsavel));
    const adultos = s.alunos.filter((a) => !a.crianca).length;
    if (s.clientes.size !== adultos + comResp.size) problemas.push(`clientes no Asaas: ${s.clientes.size}, esperado ${adultos + comResp.size}`);
    // nenhum aviso depois do cancelamento
    for (const c of s.cancelamentos) {
      const aposCancel = bd["notificacoes"]!.filter((x) => x["charge_id"] && cobr.find((cc) => cc["id"] === x["charge_id"])?.["enrollment_id"] === c.mid && x["criado_dia"] > somaDias(c.dia, 1));
      if (aposCancel.length) problemas.push(`${c.mid}: ${aposCancel.length} aviso(s) gerado(s) depois de cancelar`);
    }
    const chaves = bd["notificacoes"]!.map((x) => x["chave"]);
    if (new Set(chaves).size !== chaves.length) problemas.push("aviso duplicado");

    // 6) formas de cobrança
    const porMetodo: Record<string, number> = {};
    let pixAutoForaDaJanela = 0;
    for (const [id, p] of s.pagamentos) {
      void id;
      porMetodo[p.billingType + (p.pixAuto ? "+autorizacao" : "")] = (porMetodo[p.billingType + (p.pixAuto ? "+autorizacao" : "")] ?? 0) + 1;
      if (p.pixAuto && diasEntre(p.criadoEm, p.dueDate) > 10) pixAutoForaDaJanela++;
    }
    if (pixAutoForaDaJanela) problemas.push(`${pixAutoForaDaJanela} cobrança(s) PIX Automático fora da janela de 10 dias`);

    // 7) por ano
    const ano = (iso: string) => String(iso).slice(0, 4);
    const porAno: Record<string, { recebido: number; emitido: number }> = {};
    for (const c of cobr) {
      const a1 = ano(c["criado_dia"]);
      porAno[a1] ??= { recebido: 0, emitido: 0 };
      porAno[a1]!.emitido = r2(porAno[a1]!.emitido + Number(c["amount"]));
      if (c["status"] === "pago") {
        const a2 = ano(c["paid_at"]);
        porAno[a2] ??= { recebido: 0, emitido: 0 };
        porAno[a2]!.recebido = r2(porAno[a2]!.recebido + Number(c["amount"]));
      }
    }
    const ativas = matriculas.filter((m) => m["status"] === "ativa");
    const mrr = r2(ativas.reduce((t, m) => t + Number(m["monthly_amount"]), 0));
    const avisosPorTipo: Record<string, number> = {};
    for (const x of wa) avisosPorTipo[String(x["tipo"])] = (avisosPorTipo[String(x["tipo"])] ?? 0) + 1;
    const eventos: Record<string, number> = {};
    for (const e of s.eventos) eventos[e.tipo] = (eventos[e.tipo] ?? 0) + 1;

    Object.assign(rel, {
      alunosCadastrados: bd["students"]!.length,
      criancas: idsCriancas.size,
      responsaveis: comResp.size,
      matriculas: porSit,
      cobrancasGeradas: cobr.length,
      cobrancasPorSituacao: sit,
      cobrancasPorForma: porMetodo,
      clientesNoAsaas: s.clientes.size,
      baixasEmDinheiro: s.baixasEmDinheiro,
      eventos,
      receitaPorAno: porAno,
      mensalidadesAtivasHoje: mrr,
      reajustesConferidos: conferidasReajuste,
      trocasDePlanoConferidas: trocasOk,
      trocasDePlanoComParcelasAntigasNoPrecoVelho: trocasComParcelasAntigas,
      avisosWhatsApp: avisosPorTipo,
      graduacoesPorAno: s.graduacoes,
      graduacoesRegistradas: bd["graduations"]!.length,
      problemas: problemas.length,
    });

    const arquivo = process.env["RELATORIO_SIM3"];
    if (arquivo) writeFileSync(arquivo, JSON.stringify({ ...rel, listaProblemas: problemas.slice(0, 40) }, null, 2));
    process.stdout.write(`\n=== RELATORIO 3 ANOS ===\n${JSON.stringify({ ...rel, listaProblemas: problemas.slice(0, 25) }, null, 2)}\n`);
    expect(problemas).toEqual([]);
  }, 600_000);
});
