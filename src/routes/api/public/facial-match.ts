import { createFileRoute } from "@tanstack/react-router";
import { resultadoDoLog } from "@/services/facial-match.handler";
import type { CacheIdempotencia } from "@/services/facial-match.handler";

/** Cache por `idEvento` (ver `FacialMatchDeps.idempotencia`): um por processo, criado no 1º uso (import dinâmico, só servidor). */
let idempotencia: CacheIdempotencia | undefined;

/**
 * Chamada pelo serviço de reconhecimento da VPS quando confirma um aluno.
 * Autenticada por segredo compartilhado (`FACIAL_SHARED_SECRET`); contrato em
 * docs/superpowers/plans/2026-11-02-reconhecimento-facial-vps.md.
 */
export const Route = createFileRoute("/api/public/facial-match")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // SaaS multi-academia: o aluno do aviso diz a academia (o serviço facial não tem usuário). Sem achar, segue sem
        // contexto e o tratamento falha fechado.
        let academiaId: string | null = null;
        try {
          const visto: any = await request.clone().json();
          if (typeof visto?.studentId === "string") {
            const { academiaDoAluno } = await import("@/services/academia-pagamento.server");
            academiaId = await academiaDoAluno(visto.studentId);
          }
        } catch {
          /* corpo inválido: o tratamento abaixo responde */
        }
        if (!academiaId) return tratarFacial(request);
        const { comAcademia } = await import("@/lib/tenant.server");
        return comAcademia(academiaId, () => tratarFacial(request));
      },
    },
  },
});

async function tratarFacial(request: Request): Promise<Response> {
        const { handleFacialMatch, criarCacheIdempotencia } = await import("@/services/facial-match.handler");
        idempotencia ??= criarCacheIdempotencia();
        const { registrarPresencaFacial } = await import("@/services/facial-attendance.server");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

        return handleFacialMatch(request, {
          segredo: process.env["FACIAL_SHARED_SECRET"],
          idempotencia,
          registrar: registrarPresencaFacial,
          logar: async (e) => {
            const { error } = await supabaseAdmin.from("facial_attempts_logs").insert({
              result: resultadoDoLog(e.status),
              similarity_score: e.similarity,
              student_id: e.studentId,
              terminal_id: e.terminalId,
              inference_duration_ms: e.inferenciaMs,
              face_count: e.rostos ?? 1,
            });
            if (error) throw error;
          },
          aoPresencaComPendencia: async (e) => {
            const { avisarProfessoresPendencia } =
              await import("@/services/avisos/avisar-professores.server");
            await avisarProfessoresPendencia({
              supabase: supabaseAdmin,
              studentId: e.studentId,
              turmaId: e.turmaId,
            });
          },
        });
}
