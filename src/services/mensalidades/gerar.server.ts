import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import { camposAsaas } from "@/lib/atraso";
import { carregarRegraAtraso } from "@/services/regra-atraso.server";
import { ANTECEDENCIA_PIX_AUTOMATICO_DIAS } from "@/lib/pix-automatico";
import {
  antecedenciaDoCiclo,
  deveGerar,
  diasEntre,
  passoEmMeses,
  proximoVencimento,
  rotuloCompetencia,
} from "@/lib/mensalidades";

/**
 * Geração automática das mensalidades (do 2º mês em diante). A matrícula cria só a PRIMEIRA cobrança; sem este passo
 * o aluno nunca mais seria cobrado.
 *
 * Roda a cada ciclo do agendador (15 min) e é idempotente: o próximo vencimento sai do último vencimento já gravado
 * e o banco tem um índice único (matrícula + vencimento, `charges_mensalidade_uidx`) que impede duplicar mesmo se
 * dois ciclos se cruzarem. Falha de um aluno nunca para os outros.
 *
 * Vencimento que já passou (sistema parado por mais que a antecedência) NÃO é gerado sozinho: o Asaas recusa data
 * passada e mudar a data bagunçaria o dia de vencimento. Essas matrículas aparecem em `atrasadas` para a
 * administração resolver.
 */

export interface AsaasMensalidades {
  getOrCreateCustomer(d: {
    name: string;
    cpfCnpj: string;
    email: string | undefined;
    mobilePhone: string | undefined;
  }): Promise<{ id: string }>;
  createPayment(d: {
    customer: string;
    billingType: "PIX" | "CREDIT_CARD" | "BOLETO" | "UNDEFINED";
    value: number;
    dueDate: string;
    description: string;
    externalReference?: string;
    pixAutomaticAuthorizationId?: string;
    fine?: { value: number };
    interest?: { value: number };
  }): Promise<{
    id: string;
    invoiceUrl?: string | null;
    pixQrCode?: string | null;
    pixCopyPaste?: string | null;
  }>;
  deletePayment(id: string): Promise<unknown>;
}

export interface ResumoMensalidades {
  geradas: number;
  /** Ainda não é hora, ou já existe: nada a fazer. */
  puladas: number;
  /** Vencimento já passou: precisa de decisão humana. */
  atrasadas: string[];
  /** Matrículas que deram erro (id da matrícula + motivo curto). */
  falhas: string[];
  /** Sem chave do Asaas configurada: nada foi tentado. */
  semAsaas?: true;
}

interface Pagador {
  nome: string;
  cpf: string;
  email: string | undefined;
  telefone: string | undefined;
}

type Linha = Record<string, any>;

const LIMITE_PADRAO = 100;

function pagadorDe(matricula: Linha): Pagador | null {
  const p: Linha | null = matricula["guardians"] ?? matricula["students"] ?? null;
  if (!p?.["full_name"] || !p?.["cpf"]) return null;
  return {
    nome: p["full_name"],
    cpf: String(p["cpf"]).replace(/\D/g, ""),
    email: p["email"] || undefined,
    telefone: p["phone"] ? String(p["phone"]).replace(/\D/g, "") : undefined,
  };
}

export interface OpcoesGeracao {
  supabase: SupabaseClient;
  asaas: AsaasMensalidades;
  agora?: Date | undefined;
  /** Só para mensais: dias de antecedência (semestral e anual têm a própria, ver `antecedenciaDoCiclo`). */
  antecedenciaDias?: number | undefined;
  limite?: number | undefined;
  /** Gera só desta matrícula (botão "Antecipar"). */
  matriculaId?: string | undefined;
  /** Ignora a antecedência e gera a próxima parcela agora, uma só (antecipar o vencimento). */
  antecipar?: boolean | undefined;
}

/** Cria a cobrança de um vencimento no Asaas e no banco. Devolve `false` se outro ciclo já tinha criado. */
export async function criarCobrancaDaMatricula(
  deps: Pick<OpcoesGeracao, "supabase" | "asaas" | "agora"> & { hoje?: string | undefined },
  m: Linha,
  vencimento: string,
): Promise<"criada" | "duplicada"> {
  const valor = Number(m["monthly_amount"]);
  const pagador = pagadorDe(m);
  if (!valor || !pagador) throw new Error(!valor ? "sem valor" : "pagador sem CPF/nome");

  const cliente = await deps.asaas.getOrCreateCustomer({
    name: pagador.nome,
    cpfCnpj: pagador.cpf,
    email: pagador.email,
    mobilePhone: pagador.telefone,
  });
  const plano = (m["plans"] as Linha | null)?.["name"] ?? "Plano";
  const descricao = `Mensalidade ${rotuloCompetencia(vencimento)} - ${plano}`;
  // Pix Automático ATIVO: a cobrança leva o id da autorização e o banco do aluno debita no vencimento.
  // O Asaas só aceita o débito automático com poucos dias de antecedência (ANTECEDENCIA_PIX_AUTOMATICO_DIAS): uma cobrança mais
  // distante (ex.: destrancar a matrícula com o próximo vencimento a 25 dias) sai como PIX comum, sem ligar à autorização.
  const hoje = deps.hoje ?? brtParts(deps.agora ?? new Date()).todayISO;
  const autorizacao =
    pixAutomaticoAtivo(m) && diasEntre(hoje, vencimento) <= ANTECEDENCIA_PIX_AUTOMATICO_DIAS ? String(m["pix_automatic_authorization_id"]) : null;
  const pagamento = await deps.asaas.createPayment({
    customer: cliente.id,
    // Cartão não pode ser debitado sozinho (não guardamos o token do cartão): quem paga no cartão recebe uma fatura
    // em que escolhe PIX, boleto ou cartão. Quem paga por PIX recebe PIX com QR Code.
    billingType: autorizacao || m["payment_method"] === "pix" ? "PIX" : "UNDEFINED",
    ...(autorizacao ? { pixAutomaticAuthorizationId: autorizacao } : {}),
    value: valor,
    dueDate: vencimento,
    description: descricao,
    externalReference: `${m["id"]}:${vencimento}`,
    // Multa e juros de Configurações: o Asaas calcula o valor atualizado para quem pagar depois de vencer.
    ...camposAsaas(await carregarRegraAtraso(deps.supabase)),
  });

  const { error: eIns } = await deps.supabase.from("charges").insert({
    student_id: m["student_id"],
    enrollment_id: m["id"],
    amount: valor,
    due_date: vencimento,
    status: "pendente",
    payment_method: m["payment_method"] ?? "pix",
    description: descricao,
    asaas_payment_id: pagamento.id,
    invoice_url: pagamento.invoiceUrl ?? null,
    pix_qr_code: pagamento.pixQrCode ?? null,
    pix_copy_paste: pagamento.pixCopyPaste ?? null,
    origin: "recorrente",
  });
  if (eIns) {
    // Não deixa uma cobrança órfã no Asaas (o aluno poderia pagar algo que o sistema não conhece).
    await deps.asaas.deletePayment(pagamento.id).catch((e) => console.error("[mensalidades] desfazer falhou:", e));
    // 23505 = outro ciclo gerou a mesma mensalidade primeiro: não é erro.
    if ((eIns as { code?: string }).code === "23505") return "duplicada";
    throw eIns;
  }
  return "criada";
}

export const COLUNAS_MATRICULA =
  "id, student_id, plan_id, cycle, due_day, monthly_amount, end_date, payment_method, " +
  "pix_automatic_authorization_id, pix_automatic_status, " +
  "plans(name), students(full_name, cpf, email, phone), guardians:payer_guardian_id(full_name, cpf, email, phone)";

/** Teto de parcelas criadas por matrícula num ciclo (um ano inteiro). */
const MAXIMO_POR_MATRICULA = 13;

/** Matrícula com autorização de Pix Automático ATIVA. */
export function pixAutomaticoAtivo(m: Linha): boolean {
  return m["pix_automatic_status"] === "ativa" && !!m["pix_automatic_authorization_id"];
}

/** Meses do ciclo contratado: mensal 1, semestral 6, anual 12. */
const mesesDoCiclo = passoEmMeses;

/**
 * Ciclo fechado (semestral/anual): a matrícula passa a mensal pelo preço mensal normal do plano. Devolve a matrícula
 * já atualizada, ou `null` se o plano não tem preço mensal (aí segue como está, sem inventar valor).
 */
async function renovarComoMensal(supabase: SupabaseClient, m: Linha): Promise<Linha | null> {
  const { data: preco } = await supabase
    .from("plan_prices")
    .select("monthly_amount")
    .eq("plan_id", m["plan_id"])
    .eq("cycle", "mensal")
    .maybeSingle();
  const valor = Number((preco as Linha | null)?.["monthly_amount"]);
  if (!valor) return null;
  const { error } = await supabase.from("enrollments").update({ cycle: "mensal", monthly_amount: valor }).eq("id", m["id"]);
  if (error) throw error;
  return { ...m, cycle: "mensal", monthly_amount: valor };
}

export async function gerarMensalidades(deps: OpcoesGeracao): Promise<ResumoMensalidades> {
  const hoje = brtParts(deps.agora ?? new Date()).todayISO;
  const resumo: ResumoMensalidades = { geradas: 0, puladas: 0, atrasadas: [], falhas: [] };

  // Lê TODAS as matrículas ativas, em páginas ordenadas por id. Antes lia só as 100 primeiras: com mais de 100 alunos
  // ativos, o resto nunca recebia a mensalidade do mês, em silêncio. Uma matrícula só (`matriculaId`) ou um `limite`
  // explícito leem uma página só, como antes.
  const tamanhoPagina = deps.limite ?? LIMITE_PADRAO;
  const matriculas: Linha[] = [];
  for (let desde = 0; ; desde += tamanhoPagina) {
    let consulta = deps.supabase
      .from("enrollments")
      .select(COLUNAS_MATRICULA)
      .eq("status", "ativa")
      .order("id");
    if (deps.matriculaId) consulta = consulta.eq("id", deps.matriculaId);
    const { data, error } = await consulta.range(desde, desde + tamanhoPagina - 1);
    if (error) throw error;
    const pagina = (data ?? []) as unknown as Linha[];
    matriculas.push(...pagina);
    if (deps.matriculaId || deps.limite !== undefined || pagina.length < tamanhoPagina) break;
  }

  for (const original of matriculas) {
    let m = original;
    try {
      const maximo = deps.antecipar ? 1 : MAXIMO_POR_MATRICULA;

      // Último vencimento de mensalidade (cobrança sem produto), de qualquer situação: uma cobrança cancelada de
      // propósito não deve ser recriada a cada ciclo.
      const { data: ultimas, error: eUlt } = await deps.supabase
        .from("charges")
        .select("due_date")
        .eq("enrollment_id", m["id"])
        .is("product_id", null)
        .eq("cancelada_por_trava", false)
        .order("due_date", { ascending: false });
      if (eUlt) throw eUlt;
      const lista = (ultimas as Linha[] | null) ?? [];
      let ultimo = lista[0]?.["due_date"] as string | undefined;
      if (!ultimo) {
        resumo.puladas++; // sem 1ª cobrança: não é papel deste passo
        continue;
      }
      // Quantas parcelas o ciclo já tem (a da matrícula conta): fechado o ciclo, a matrícula renova como mensal.
      let jaCriadas = lista.length;

      let criadas = 0;
      while (criadas < maximo) {
        const meses = mesesDoCiclo(String(m["cycle"]));
        const renovando = meses > 1 && jaCriadas >= meses;
        // Todo ciclo é cobrado mês a mês: semestral e anual são parcelas mensais criadas com antecedência.
        // Ciclo fechado: passa a valer o mensal (só a próxima parcela, 10 dias antes, como qualquer mensal).
        let janela = antecedenciaDoCiclo(renovando ? "mensal" : String(m["cycle"]), deps.antecedenciaDias ?? 10);
        // Pix Automático: o Asaas só aceita criar o débito com 2 a 10 dias úteis de antecedência, mesmo em semestral/anual.
        if (pixAutomaticoAtivo(m)) janela = Math.min(janela, ANTECEDENCIA_PIX_AUTOMATICO_DIAS);
        const proximo = proximoVencimento(ultimo, Number(m["due_day"]), 1);
        if (m["end_date"] && proximo > m["end_date"]) break;
        if (!deveGerar(proximo, hoje, deps.antecipar ? Number.MAX_SAFE_INTEGER : janela)) break;
        if (diasEntre(hoje, proximo) < 0) {
          resumo.atrasadas.push(String(m["id"]));
          break;
        }
        if (renovando) {
          const novo = await renovarComoMensal(deps.supabase, m);
          if (novo) m = novo;
        }
        const r = await criarCobrancaDaMatricula(deps, m, proximo);
        jaCriadas++;
        if (r === "criada") {
          resumo.geradas++;
          criadas++;
        }
        ultimo = proximo;
      }
      if (criadas === 0) resumo.puladas++;
    } catch (erro) {
      console.error("[mensalidades] falha na matrícula", m["id"], erro);
      resumo.falhas.push(`${m["id"]}: ${erro instanceof Error ? erro.message.slice(0, 120) : "erro"}`);
    }
  }

  return resumo;
}
