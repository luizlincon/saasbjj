import type { SupabaseClient } from "@supabase/supabase-js";
import { ASSUNTO, montarMensagem } from "@/lib/avisos/mensagem";
import { calcularExpiracao, proximaAbertura } from "@/lib/avisos/tempo";
import type { Canal, TipoAviso } from "@/lib/avisos/tipos";
import { emailValido, normalizarTelefone } from "@/lib/whatsapp";
import { resolverDestinatarios } from "./gerar.server";

/**
 * Jeito único de qualquer funcionalidade avisar um aluno (matrícula confirmada, cobrança de produto, graduação,
 * ausência...). Resolve o destinatário (o próprio aluno; os responsáveis se for menor), monta o texto pelo modelo
 * em `whatsapp_templates` (chave = tipo) e grava uma linha por canal na fila `notificacoes`. O envio é do timer.
 *
 * Idempotente: a chave única é `tipo:evento:destinatário:canal`. Chamar de novo para o mesmo evento não duplica.
 */

export interface EnfileirarDeps {
  supabase: SupabaseClient;
  studentId: string;
  tipo: TipoAviso;
  /** Identifica o EVENTO na chave de idempotência (ex.: id da matrícula). Destinatário e canal são acrescentados. */
  evento: string;
  /** Variáveis do modelo além de `nome` (do destinatário) e `aluno`. */
  variaveis?: Record<string, string> | undefined;
  /**
   * Cobrança ligada ao aviso (só para avisos com `link_regularizacao`): o envio relê a cobrança e cancela o aviso se
   * ela já foi paga. Não informar nos demais tipos.
   */
  chargeId?: string | undefined;
  agora?: Date | undefined;
}

const CANAIS: Array<Exclude<Canal, "painel">> = ["whatsapp", "email"];

const primeiroNome = (nome: string) => nome.trim().split(/\s+/)[0] ?? "";

interface AlunoParaAviso {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  is_minor: boolean;
  guardian_students: Array<{
    is_payer?: boolean | null;
    relationship?: string | null;
    guardians: { id: string; full_name: string; phone: string | null; email: string | null } | null;
  }> | null;
}

export async function enfileirarAvisoAoAluno(deps: EnfileirarDeps): Promise<{ criados: number }> {
  const { supabase, tipo } = deps;
  const agora = deps.agora ?? new Date();

  const { data: bruto, error: erroAluno } = await supabase
    .from("students")
    .select(
      "id, full_name, phone, email, is_minor, guardian_students(is_payer, relationship, guardians(id, full_name, phone, email))",
    )
    .eq("id", deps.studentId)
    .maybeSingle();
  if (erroAluno) throw erroAluno;
  const aluno = bruto as AlunoParaAviso | null;
  if (!aluno) return { criados: 0 };

  const { data: modelo, error: erroModelo } = await supabase
    .from("whatsapp_templates")
    .select("body")
    .eq("key", tipo)
    .eq("active", true)
    .maybeSingle();
  if (erroModelo) throw erroModelo;
  if (!modelo?.body) {
    console.error(
      `[avisos] modelo "${tipo}" ausente ou inativo em whatsapp_templates: aviso não gerado`,
    );
    return { criados: 0 };
  }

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
    // Só os avisos de dinheiro vão ao titular que paga por um dependente adulto (cônjuge); graduação, ausência etc. não.
    { incluirPagadorDeAdulto: tipo === "matricula_confirmada" || tipo === "cobranca_avulsa" },
  );

  const enviarApos = proximaAbertura(agora).toISOString();
  const expiraEm = calcularExpiracao(tipo, agora).toISOString();
  const linhas: Array<Record<string, unknown>> = [];

  for (const dest of destinatarios) {
    const variaveis = {
      ...deps.variaveis,
      nome: primeiroNome(dest.nome),
      aluno: aluno.full_name,
    };
    const texto = montarMensagem(modelo.body, variaveis);

    for (const canal of CANAIS) {
      const destino =
        canal === "whatsapp" ? normalizarTelefone(dest.telefone) : emailValido(dest.email);
      linhas.push({
        chave: `${tipo}:${deps.evento}:${dest.guardianId ?? dest.studentId}:${canal}`,
        tipo,
        canal,
        destinatario_tipo: dest.tipo,
        student_id: dest.studentId,
        guardian_id: dest.guardianId,
        charge_id: deps.chargeId ?? null,
        destino,
        template_key: tipo,
        variaveis,
        assunto: canal === "email" ? ASSUNTO[tipo] : null,
        texto,
        status: destino ? "pendente" : "sem_destino",
        enviar_apos: enviarApos,
        expira_em: expiraEm,
      });
    }
  }

  // Com ignoreDuplicates o banco devolve só as linhas realmente inseridas.
  const { data: inseridas, error } = await supabase
    .from("notificacoes")
    .upsert(linhas, { onConflict: "chave", ignoreDuplicates: true })
    .select("id");
  if (error) throw error;
  return { criados: (inseridas ?? []).length };
}
