import type { SupabaseClient } from "@supabase/supabase-js";
import { avisosDevidos, chaveAviso, whatsappPermitido } from "@/lib/avisos/regua";
import { ASSUNTO, montarMensagem } from "@/lib/avisos/mensagem";
import { calcularExpiracao, proximaAbertura } from "@/lib/avisos/tempo";
import type { Canal, TipoAviso } from "@/lib/avisos/tipos";
import { brtParts } from "@/lib/brt";
import { emailValido, normalizarTelefone } from "@/lib/whatsapp";

/**
 * Gera os avisos de cobrança devidos. Chamado pela varredura de 15 min e, para uma cobrança só, pelo
 * webhook do Asaas. Idempotente: a chave única da fila impede linha repetida, então rodar de novo é seguro.
 */

export interface Destinatario {
  tipo: "aluno" | "responsavel";
  studentId: string;
  guardianId: string | null;
  nome: string;
  telefone: string | null;
  email: string | null;
}

interface AlunoContato {
  id: string;
  nome: string;
  isMinor: boolean;
  telefone: string | null;
  email: string | null;
}

interface ResponsavelContato {
  id: string;
  nome: string;
  telefone: string | null;
  email: string | null;
  /** Titular que PAGA por um dependente adulto (cônjuge): recebe os avisos de cobrança além do próprio aluno. */
  pagadorDeAdulto?: boolean;
}

const temContato = (c: { telefone: string | null; email: string | null }) =>
  normalizarTelefone(c.telefone) !== null || emailValido(c.email) !== null;

/**
 * Maior de idade recebe o próprio aviso. Menor: todos os responsáveis com algum contato válido; se nenhum
 * tiver, o próprio aluno (a linha sai `sem_destino` se ele também não tiver).
 */
export function resolverDestinatarios(
  aluno: AlunoContato,
  responsaveis: ResponsavelContato[],
  opcoes: { incluirPagadorDeAdulto?: boolean } = {},
): Destinatario[] {
  const doAluno: Destinatario = {
    tipo: "aluno",
    studentId: aluno.id,
    guardianId: null,
    nome: aluno.nome,
    telefone: aluno.telefone,
    email: aluno.email,
  };
  if (!aluno.isMinor) {
    // Dependente adulto (cônjuge): quem paga é o titular. Ele recebe os avisos de COBRANÇA junto com o aluno.
    const pagadores = opcoes.incluirPagadorDeAdulto ? responsaveis.filter((g) => g.pagadorDeAdulto && temContato(g)) : [];
    return [
      doAluno,
      ...pagadores.map((g) => ({
        tipo: "responsavel" as const,
        studentId: aluno.id,
        guardianId: g.id,
        nome: g.nome,
        telefone: g.telefone,
        email: g.email,
      })),
    ];
  }

  const comContato = responsaveis.filter(temContato);
  if (comContato.length === 0) return [doAluno];
  return comContato.map((g) => ({
    tipo: "responsavel" as const,
    studentId: aluno.id,
    guardianId: g.id,
    nome: g.nome,
    telefone: g.telefone,
    email: g.email,
  }));
}

interface LinhaCobranca {
  id: string;
  due_date: string;
  status: "pendente" | "vencido" | "pago" | "cancelado" | "estornado";
  invoice_url: string | null;
  product_id: string | null;
  enrollments: { status: string; plan: { name: string } | null } | null;
  students: {
    id: string;
    full_name: string;
    phone: string | null;
    email: string | null;
    is_minor: boolean;
    status: string;
    guardian_students: Array<{
      is_payer?: boolean | null;
      relationship?: string | null;
      guardians: {
        id: string;
        full_name: string;
        phone: string | null;
        email: string | null;
      } | null;
    }> | null;
  } | null;
}

const TAMANHO_DA_PAGINA = 500;
const CANAIS_DE_ENVIO: Array<Exclude<Canal, "painel">> = ["whatsapp", "email"];
const TIPOS_DE_COBRANCA: TipoAviso[] = ["lembrete_vespera", "vencimento", "atraso"];

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

export interface GerarDeps {
  supabase: SupabaseClient;
  agora?: Date | undefined;
  /** Só esta cobrança (webhook de atraso); sem isto, varre todas as pendentes/vencidas. */
  chargeId?: string | undefined;
}

export async function gerarAvisos(deps: GerarDeps): Promise<{ criados: number }> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();
  const { todayISO } = brtParts(agora);

  // Só o que a régua pode usar, filtrado no banco: matrícula `ativa` ou `pendente`, aluno elegível e vencimento até amanhã (o
  // que vence depois não gera aviso hoje). Sem isso a consulta cresce com o histórico de cobranças vencidas e o
  // PostgREST corta a resposta no limite (≈1000 linhas) sem erro, deixando cobrança de fora em silêncio.
  const amanha = new Date(Date.parse(`${todayISO}T00:00:00Z`) + 86_400_000)
    .toISOString()
    .slice(0, 10);
  const cobrancas: unknown[] = [];
  for (let desde = 0; ; desde += TAMANHO_DA_PAGINA) {
    let consulta = supabase
      .from("charges")
      .select(
        "id, due_date, status, invoice_url, product_id, enrollments!inner(status, plan:plans(name)), " +
          "students!inner(id, full_name, phone, email, is_minor, status, " +
          "guardian_students(is_payer, relationship, guardians(id, full_name, phone, email)))",
      )
      .in("status", ["pendente", "vencido"])
      // Cobrança de R$ 0,00 (parcela de cortesia do cupom de meses pagos que ficou aberta) nunca vira aviso de cobrança.
      .gt("amount", 0)
      // `pendente` + aluno `inativo` = cadastro novo que ainda não pagou a 1ª cobrança (a régua decide o que vale).
      .in("enrollments.status", ["ativa", "pendente"])
      .in("students.status", ["ativo", "inadimplente", "inativo"])
      .lte("due_date", amanha)
      .order("id")
      .range(desde, desde + TAMANHO_DA_PAGINA - 1);
    if (deps.chargeId) consulta = consulta.eq("id", deps.chargeId);
    const { data: pagina, error } = await consulta;
    if (error) throw error;
    cobrancas.push(...(pagina ?? []));
    if (deps.chargeId || (pagina ?? []).length < TAMANHO_DA_PAGINA) break;
  }

  const { data: modelosBrutos, error: erroModelos } = await supabase
    .from("whatsapp_templates")
    .select("key, body")
    .in("key", TIPOS_DE_COBRANCA)
    .eq("active", true);
  if (erroModelos) throw erroModelos;
  const modelos = new Map(
    (modelosBrutos ?? []).map((m: { key: string; body: string }) => [m.key, m.body]),
  );

  const abertura = proximaAbertura(agora).toISOString();
  const linhas: Array<Record<string, unknown>> = [];
  const modelosFaltando = new Set<string>();

  for (const c of (cobrancas ?? []) as unknown as LinhaCobranca[]) {
    if (!c.students || !c.enrollments) continue;

    const devidosDaRegua = avisosDevidos(
      {
        id: c.id,
        dueDate: c.due_date,
        status: c.status,
        matriculaStatus: c.enrollments.status,
        alunoStatus: c.students.status,
      },
      todayISO,
    );
    // Cobrança de produto já foi anunciada na criação (`cobranca_avulsa`); os modelos de véspera e de vencimento falam
    // em "mensalidade" e "plano", então só o atraso (texto neutro) vale para ela.
    const devidos = c.product_id
      ? devidosDaRegua.filter((d) => d.tipo === "atraso")
      : devidosDaRegua;

    const aluno = c.students;
    const destinatarios = resolverDestinatarios(
      {
        id: aluno.id,
        nome: aluno.full_name,
        isMinor: aluno.is_minor,
        telefone: aluno.phone,
        email: aluno.email,
      },
      (aluno.guardian_students ?? []).flatMap((gs) =>
        gs.guardians
          ? [
              {
                id: gs.guardians.id,
                nome: gs.guardians.full_name,
                telefone: gs.guardians.phone,
                email: gs.guardians.email,
                pagadorDeAdulto: gs.is_payer === true && gs.relationship === "conjuge",
              },
            ]
          : [],
      ),
      { incluirPagadorDeAdulto: true },
    );

    for (const devido of devidos) {
      const corpo = modelos.get(devido.tipo);
      if (!corpo) {
        modelosFaltando.add(devido.tipo);
        continue;
      }

      for (const dest of destinatarios) {
        const variaveis = {
          nome: primeiroNome(dest.nome),
          aluno: aluno.full_name,
          plano: c.enrollments.plan?.name ?? "",
          data_vencimento: dataBR(c.due_date),
          dias_atraso: String(devido.diasAtraso),
          link_regularizacao: c.invoice_url ?? "",
        };
        const texto = montarMensagem(corpo, variaveis);

        for (const canal of CANAIS_DE_ENVIO) {
          // WhatsApp de cobrança: só vencimento e atraso; a véspera não gera linha de WhatsApp.
          if (canal === "whatsapp" && !whatsappPermitido(devido.tipo)) continue;
          const destino =
            canal === "whatsapp" ? normalizarTelefone(dest.telefone) : emailValido(dest.email);
          const [status, erroLinha] = !c.invoice_url
            ? (["falhou", "sem link"] as const)
            : !destino
              ? (["sem_destino", null] as const)
              : (["pendente", null] as const);

          linhas.push({
            chave: chaveAviso({
              tipo: devido.tipo,
              chargeId: c.id,
              n: devido.n,
              destinatarioId: dest.guardianId ?? dest.studentId,
              canal,
            }),
            tipo: devido.tipo,
            canal,
            destinatario_tipo: dest.tipo,
            student_id: dest.studentId,
            guardian_id: dest.guardianId,
            charge_id: c.id,
            destino,
            template_key: devido.tipo,
            variaveis,
            assunto: canal === "email" ? ASSUNTO[devido.tipo] : null,
            texto,
            status,
            erro: erroLinha,
            enviar_apos: abertura,
            expira_em: calcularExpiracao(devido.tipo, agora).toISOString(),
          });
        }
      }
    }
  }

  for (const tipo of modelosFaltando) {
    console.error(
      `[avisos] modelo "${tipo}" ausente ou inativo em whatsapp_templates: aviso não gerado`,
    );
  }
  if (linhas.length === 0) return { criados: 0 };

  // Com ignoreDuplicates o banco devolve só as linhas realmente inseridas.
  const { data: inseridas, error: erroUpsert } = await supabase
    .from("notificacoes")
    .upsert(linhas, { onConflict: "chave", ignoreDuplicates: true })
    .select("id");
  if (erroUpsert) throw erroUpsert;
  return { criados: (inseridas ?? []).length };
}

/**
 * Acelerador para o webhook `PAYMENT_OVERDUE`: gera os avisos só desta cobrança, na hora. Nunca lança: se
 * falhar, o webhook não pode responder erro (o Asaas reenviaria o evento) e a varredura de 15 min cobre o caso.
 */
export async function gerarAvisosDaCobranca(
  supabase: SupabaseClient,
  chargeId: string,
  agora?: Date,
): Promise<void> {
  try {
    await gerarAvisos({ supabase, chargeId, agora });
  } catch (erro) {
    console.error(
      "[avisos] falha ao gerar aviso de atraso pelo webhook (a varredura repete):",
      erro,
    );
  }
}
