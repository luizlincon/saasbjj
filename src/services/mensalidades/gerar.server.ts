import type { SupabaseClient } from "@supabase/supabase-js";
import { brtParts } from "@/lib/brt";
import { camposAsaas } from "@/lib/atraso";
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";
import { mensalNaRenovacao } from "@/lib/desconto-matricula";
import { formatarMotivo, motivoDoAsaas } from "@/lib/payments/motivo-recusa";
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
    /** Cartão salvo: cobra no token (o Asaas captura na hora). Exige o IP de quem autorizou o cartão. */
    creditCardToken?: string;
    remoteIp?: string;
    fine?: { value: number };
    interest?: { value: number };
  }): Promise<{
    id: string;
    status?: string | null;
    invoiceUrl?: string | null;
    pixQrCode?: string | null;
    pixCopyPaste?: string | null;
  }>;
  deletePayment(id: string): Promise<unknown>;
  /** Opcional: acha a cobrança já criada para a referência (idempotência da cobrança no cartão). */
  buscarPagamentoPorReferencia?(referencia: string): Promise<{ id: string; status?: string | null; invoiceUrl?: string | null } | null>;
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
  /** Chamado quando o cartão é aprovado na hora: dá baixa já, sem depender do webhook (que pode chegar antes da cobrança existir). */
  aoPagarNoCartao?: ((chargeId: string) => Promise<void>) | undefined;
}

/** Cartão salvo ainda válido para cobrar (o aluno pode ter trocado ou o banco recusado antes). */
export function cartaoAtivo(m: Linha): boolean {
  const c = m["cartoes_salvos"] as Linha | null | undefined;
  return !!c && c["status"] === "ativo" && !!c["token"] && !!c["remote_ip"];
}

const aprovado = (status: unknown) => ["CONFIRMED", "RECEIVED"].includes(String(status ?? ""));
/** O Asaas recusa a cobrança do cartão com HTTP 400 (e não cria a cobrança). Outros erros (rede, 5xx) NÃO são recusa. */
const foiRecusa = (e: unknown) => /Asaas API error: 400/.test(String((e as Error)?.message));

/** Cria a cobrança de um vencimento no Asaas e no banco. Devolve `false` se outro ciclo já tinha criado. */
export async function criarCobrancaDaMatricula(
  deps: Pick<OpcoesGeracao, "supabase" | "asaas" | "agora" | "aoPagarNoCartao"> & { hoje?: string | undefined },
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
  const referencia = `${m["id"]}:${vencimento}`;
  const regra = camposAsaas(await carregarRegraAtraso(deps.supabase));

  // Cartão salvo: no DIA do vencimento cobra no token (o Asaas captura na hora, então nunca antes da data). Antecipar ou
  // destrancar com vencimento futuro cai na fatura. Recusado (HTTP 400): marca o cartão como recusado e gera a fatura
  // do mesmo mês, para o aluno pagar por PIX; os meses seguintes saem em fatura até ele trocar o cartão.
  type Pag = { id: string; status?: string | null; invoiceUrl?: string | null; pixQrCode?: string | null; pixCopyPaste?: string | null };
  let pagamento: Pag | null = null;
  let noCartao = false;
  if (cartaoAtivo(m) && diasEntre(hoje, vencimento) <= 0) {
    const cartao = m["cartoes_salvos"] as Linha;
    const existente = await deps.asaas.buscarPagamentoPorReferencia?.(referencia);
    if (existente) {
      pagamento = existente;
      noCartao = true;
    } else {
      try {
        pagamento = await deps.asaas.createPayment({
          customer: cliente.id,
          billingType: "CREDIT_CARD",
          creditCardToken: String(cartao["token"]),
          remoteIp: String(cartao["remote_ip"]),
          value: valor,
          dueDate: vencimento,
          description: descricao,
          externalReference: referencia,
          ...regra,
        });
        noCartao = true;
      } catch (e) {
        if (!foiRecusa(e)) throw e;
        // O motivo que o Asaas devolveu (ex.: saldo insuficiente) é guardado para o aluno ver e agir.
        const motivo = formatarMotivo(motivoDoAsaas(e));
        console.error("[mensalidades] cartão recusado na matrícula", m["id"], motivo);
        await deps.supabase
          .from("cartoes_salvos")
          .update({ status: "recusado", motivo_recusa: motivo })
          .eq("id", cartao["id"]);
        m["cartoes_salvos"] = { ...cartao, status: "recusado" };
      }
    }
  }
  if (!pagamento) {
    pagamento = await deps.asaas.createPayment({
      customer: cliente.id,
      // Sem cartão utilizável: quem paga no cartão recebe uma fatura em que escolhe PIX, boleto ou cartão. Quem paga por PIX
      // recebe PIX com QR Code.
      billingType: autorizacao || m["payment_method"] === "pix" ? "PIX" : "UNDEFINED",
      ...(autorizacao ? { pixAutomaticAuthorizationId: autorizacao } : {}),
      value: valor,
      dueDate: vencimento,
      description: descricao,
      externalReference: referencia,
      // Multa e juros de Configurações: o Asaas calcula o valor atualizado para quem pagar depois de vencer.
      ...regra,
    });
  }

  const { error: eIns } = await deps.supabase.from("charges").insert({
    student_id: m["student_id"],
    enrollment_id: m["id"],
    amount: valor,
    due_date: vencimento,
    status: "pendente",
    payment_method: noCartao ? "cartao_credito" : (m["payment_method"] ?? "pix"),
    description: descricao,
    asaas_payment_id: pagamento.id,
    invoice_url: pagamento.invoiceUrl ?? null,
    pix_qr_code: pagamento.pixQrCode ?? null,
    pix_copy_paste: pagamento.pixCopyPaste ?? null,
    origin: "recorrente",
  });
  if (eIns) {
    // Cobrança no cartão já capturada NUNCA é apagada (o dinheiro já saiu): o próximo ciclo a encontra pela referência e grava.
    if (!noCartao) {
      // Não deixa uma cobrança órfã no Asaas (o aluno poderia pagar algo que o sistema não conhece).
      await deps.asaas.deletePayment(pagamento.id).catch((e) => console.error("[mensalidades] desfazer falhou:", e));
    }
    // 23505 = outro ciclo gerou a mesma mensalidade primeiro: não é erro.
    if ((eIns as { code?: string }).code === "23505") return "duplicada";
    throw eIns;
  }
  // Aprovado na hora no cartão: dá baixa já. O webhook pode ter chegado antes de a cobrança existir aqui.
  if (noCartao && aprovado(pagamento.status) && deps.aoPagarNoCartao) {
    const { data: gravada } = await deps.supabase.from("charges").select("id").eq("asaas_payment_id", pagamento.id).maybeSingle();
    const id = (gravada as Linha | null)?.["id"];
    if (id) await deps.aoPagarNoCartao(String(id)).catch((e) => console.error("[mensalidades] baixa do cartão falhou:", e));
  }
  return "criada";
}

export const COLUNAS_MATRICULA =
  "id, student_id, plan_id, cycle, due_day, monthly_amount, end_date, payment_method, " +
  "pix_automatic_authorization_id, pix_automatic_status, cartao_id, " +
  "cartoes_salvos:cartao_id(id, token, status, remote_ip), plans(name), students(full_name, cpf, email, phone), guardians:payer_guardian_id(full_name, cpf, email, phone)";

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
  const precoDoPlano = Number((preco as Linha | null)?.["monthly_amount"]);
  if (!precoDoPlano) return null;
  // Desconto interno da matrícula (coluna da migration de desconto): sem a coluna, o resultado é o de sempre (preço do plano).
  const { data: extra } = await supabase.from("enrollments").select("desconto_mensal").eq("id", m["id"]).maybeSingle();
  const valor = mensalNaRenovacao(precoDoPlano, Number((extra as Linha | null)?.["desconto_mensal"] ?? 0));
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
    // Cortesia (matrícula ativa com valor zero, ex.: filho do dono): nunca é cobrada. Sem isto o ciclo tentava criar uma cobrança de R$ 0
    // no Asaas a cada 15 minutos e registrava falha ("sem valor").
    if (!(Number(original["monthly_amount"]) > 0)) {
      resumo.puladas++;
      continue;
    }
    try {
      const maximo = deps.antecipar ? 1 : MAXIMO_POR_MATRICULA;

      // Último vencimento de mensalidade (cobrança sem produto), de qualquer situação: uma cobrança cancelada de
      // propósito não deve ser recriada a cada ciclo.
      const { data: ultimas, error: eUlt } = await deps.supabase
        .from("charges")
        .select("due_date, description")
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
      // A taxa de matrícula (cobrada sozinha quando a 1ª mensalidade só nasce no mês seguinte) não é parcela do ciclo.
      let jaCriadas = lista.filter((c) => !String(c["description"] ?? "").startsWith(PREFIXO_TAXA_MATRICULA)).length;

      let criadas = 0;
      while (criadas < maximo) {
        const meses = mesesDoCiclo(String(m["cycle"]));
        const renovando = meses > 1 && jaCriadas >= meses;
        // Todo ciclo é cobrado mês a mês: semestral e anual são parcelas mensais criadas com antecedência.
        // Ciclo fechado: passa a valer o mensal (só a próxima parcela, 10 dias antes, como qualquer mensal).
        let janela = antecedenciaDoCiclo(renovando ? "mensal" : String(m["cycle"]), deps.antecedenciaDias ?? 10);
        // Pix Automático: o Asaas só aceita criar o débito com 2 a 10 dias úteis de antecedência, mesmo em semestral/anual.
        if (pixAutomaticoAtivo(m)) janela = Math.min(janela, ANTECEDENCIA_PIX_AUTOMATICO_DIAS);
        // Cartão salvo: o Asaas captura na criação, então a cobrança só nasce NO DIA do vencimento (nunca adianta semestral/anual).
        if (cartaoAtivo(m)) janela = 0;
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
