import type { SupabaseClient } from "@supabase/supabase-js";
import { beltLabel, type Belt } from "@/lib/checkmat";
import { brtParts } from "@/lib/brt";
import { avaliarLinha, type MotivoRecusa } from "@/lib/graduacao/lote";
import { lerEmLotes } from "@/lib/produtos/lista";
import { dataISOValida } from "@/lib/produtos/lote";
import { enfileirarAvisoAoAluno } from "./avisos/enfileirar.server";

/**
 * Graduação de vários alunos de uma vez ("Luis marrom, Leo preta, Lincon branca...").
 *
 * Por aluno, em sequência e isolado (a falha de um não para os outros): lê faixa/grau atuais, valida (retroceder
 * só com `permitirRetrocesso`), grava em `graduations`, atualiza `students.belt/degree` e avisa `graduacao`.
 * Se a atualização da faixa do aluno falha depois do registro, o registro é desfeito (para o histórico e a faixa
 * atual não divergirem). Falha do aviso é logada e não desfaz a graduação.
 *
 * `graduations` não tem `teacher_id`: quem concedeu vai em `awarded_by` (usuário de login, `auth.users`).
 */

export interface LinhaGraduacao {
  studentId: string;
  belt: Belt;
  degree: number;
}

export interface GraduarEmLoteDeps {
  supabase: SupabaseClient;
  linhas: LinhaGraduacao[];
  /** Data da graduação `AAAA-MM-DD`. */
  dataISO: string;
  /** Usuário (auth) que concedeu; `null` quando não há (vai nulo em `awarded_by`). */
  awardedBy: string | null;
  permitirRetrocesso: boolean;
  agora?: Date | undefined;
}

export interface ResultadoGraduacao {
  studentId: string;
  nome: string;
  status: "graduado" | "recusado" | "erro";
  motivo?: MotivoRecusa;
  erro?: string;
  /** Faixa/grau antes e depois, já em texto (só em `graduado`). */
  de?: string;
  para?: string;
}

interface AlunoAtual {
  id: string;
  full_name: string;
  belt: Belt;
  degree: number;
}

const mensagem = (e: unknown) =>
  e instanceof Error
    ? e.message
    : typeof e === "object" && e && "message" in e
      ? String((e as { message: unknown }).message)
      : String(e);

const PAPEIS_QUE_GRADUAM = ["admin", "admin_master"];

/** Só a administração grava graduação em massa (igual à tela `/graduacao`); qualquer outro, ou falha na consulta, é negado. */
export async function podeGraduar(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", PAPEIS_QUE_GRADUAM)
    .limit(1)
    .maybeSingle();
  return !error && !!data;
}

export async function graduarEmLote(
  deps: GraduarEmLoteDeps,
): Promise<{ resultados: ResultadoGraduacao[] }> {
  const { supabase } = deps;
  const agora = deps.agora ?? new Date();

  if (!dataISOValida(deps.dataISO)) throw new Error("Data da graduação inválida.");
  if (deps.dataISO > brtParts(agora).todayISO) {
    throw new Error("A data da graduação não pode ser futura.");
  }

  // Primeira linha de cada aluno vale; as repetidas são descartadas.
  const vistos = new Set<string>();
  const linhas = deps.linhas.filter((l) => !vistos.has(l.studentId) && vistos.add(l.studentId));
  if (linhas.length < 1) throw new Error("Selecione pelo menos um aluno.");

  const bruto = await lerEmLotes<AlunoAtual>(
    linhas.map((l) => l.studentId),
    (lote) => supabase.from("students").select("id, full_name, belt, degree").in("id", lote),
  );
  const atuais = new Map(bruto.map((a) => [a.id, a]));

  const resultados: ResultadoGraduacao[] = [];

  for (const linha of linhas) {
    const atual = atuais.get(linha.studentId);
    const nome = atual?.full_name ?? linha.studentId;
    const registrar = (r: Omit<ResultadoGraduacao, "studentId" | "nome">) =>
      resultados.push({ studentId: linha.studentId, nome, ...r });

    try {
      if (!atual) {
        registrar({ status: "erro", erro: "Aluno não encontrado." });
        continue;
      }

      const avaliacao = avaliarLinha(
        {
          beltAtual: atual.belt,
          degreeAtual: atual.degree,
          beltNova: linha.belt,
          degreeNovo: linha.degree,
        },
        { permitirRetrocesso: deps.permitirRetrocesso },
      );
      if (!avaliacao.ok) {
        registrar({ status: "recusado", motivo: avaliacao.motivo });
        continue;
      }

      const { data: graduacao, error: erroInserir } = await supabase
        .from("graduations")
        .insert({
          student_id: linha.studentId,
          belt: linha.belt,
          degree: linha.degree,
          graduated_on: deps.dataISO,
          awarded_by: deps.awardedBy,
        })
        .select("id")
        .single();
      if (erroInserir || !graduacao) {
        registrar({
          status: "erro",
          erro: `Não foi possível registrar a graduação (${mensagem(erroInserir)}).`,
        });
        continue;
      }
      const graduacaoId = String(graduacao.id);

      const { error: erroAtualizar } = await supabase
        .from("students")
        .update({ belt: linha.belt, degree: linha.degree })
        .eq("id", linha.studentId);
      if (erroAtualizar) {
        const { error: erroDesfazer } = await supabase
          .from("graduations")
          .delete()
          .eq("id", graduacaoId);
        if (erroDesfazer) {
          console.error(
            `[graduacao-lote] graduação ${graduacaoId} ficou registrada sem atualizar a faixa do aluno ${linha.studentId}:`,
            erroDesfazer,
          );
        }
        registrar({
          status: "erro",
          erro: `Não foi possível atualizar a faixa do aluno (${mensagem(erroAtualizar)}).${erroDesfazer ? " O registro no histórico precisa de conferência manual." : ""}`,
        });
        continue;
      }

      try {
        await enfileirarAvisoAoAluno({
          supabase,
          studentId: linha.studentId,
          tipo: "graduacao",
          evento: graduacaoId,
          variaveis: { faixa: beltLabel(linha.belt, linha.degree) },
          agora,
        });
      } catch (e) {
        console.error(
          `[graduacao-lote] graduação ${graduacaoId} gravada, mas o aviso ao aluno ${linha.studentId} falhou:`,
          e,
        );
      }

      registrar({
        status: "graduado",
        de: beltLabel(atual.belt, atual.degree),
        para: beltLabel(linha.belt, linha.degree),
      });
    } catch (e) {
      console.error(`[graduacao-lote] falha ao graduar o aluno ${linha.studentId}:`, e);
      registrar({ status: "erro", erro: mensagem(e) });
    }
  }

  return { resultados };
}
