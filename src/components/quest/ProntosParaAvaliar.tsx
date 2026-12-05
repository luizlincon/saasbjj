import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ClipboardCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { confirmarGraduacaoFn, prontosParaAvaliarFn } from "@/services/graduacao-quest.functions";
import type { ProntoParaAvaliar } from "@/services/graduacao-quest.server";
import { FaixaDoAluno } from "./FaixaDoAluno";

const dataBR = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Para a equipe com a permissão "Graduar": quem fechou o ciclo de graduação e espera avaliação. O professor avalia o aluno e CONFIRMA
 * (um por vez, com conferência); nada é automático. Sem a permissão, o servidor recusa e esta área simplesmente não aparece.
 */
export function ProntosParaAvaliar() {
  const buscar = useServerFn(prontosParaAvaliarFn);
  const confirmar = useServerFn(confirmarGraduacaoFn);
  const cliente = useQueryClient();
  const [escolhido, setEscolhido] = useState<ProntoParaAvaliar | null>(null);

  const { data, isPending, isError } = useQuery({
    queryKey: ["quest-prontos-para-avaliar"],
    queryFn: () => buscar(),
    retry: false,
    staleTime: 60_000,
  });

  const confirmarMutacao = useMutation({
    mutationFn: (p: ProntoParaAvaliar) =>
      confirmar({ data: { studentId: p.studentId, esperado: p.alvo } }),
    onSuccess: (r) => {
      if (r.ok) toast.success(`Confirmado: ${r.para}.`);
      else toast.error(r.mensagem);
    },
    onError: () => toast.error("Não foi possível confirmar agora. Tente de novo."),
    onSettled: () => {
      setEscolhido(null);
      void cliente.invalidateQueries({ queryKey: ["quest-prontos-para-avaliar"] });
    },
  });

  if (isError) return null; // sem a permissão "Graduar" (ou falha): a área some, o resto do Quest continua
  if (isPending) return <Skeleton className="mb-5 h-24 w-full" />;

  return (
    <section
      className="mb-6 rounded-xl border border-border bg-card p-4"
      aria-labelledby="prontos-titulo"
    >
      <div className="flex items-center gap-2">
        <ClipboardCheck className="h-4 w-4" aria-hidden />
        <h2 id="prontos-titulo" className="font-display text-lg">
          Prontos para avaliar
        </h2>
        <span className="num rounded-full bg-muted px-2 py-0.5 text-xs">{data.length}</span>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Alunos com o ciclo de graduação fechado. Isso não é aprovação: avalie o aluno e confirme só
        quando ele estiver pronto.
      </p>

      {data.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Ninguém esperando avaliação agora.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border">
          {data.map((p) => (
            <li
              key={p.studentId}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{p.nome}</p>
                <p className="text-xs text-muted-foreground">
                  {p.rotuloAtual} <span aria-hidden>→</span>{" "}
                  <strong className="text-foreground">{p.rotuloAlvo}</strong>
                  {" · "}
                  {p.marco === "avaliacao_faixa" ? "avaliação de faixa" : "novo grau"}
                  {" · "}
                  ciclo fechou em {dataBR(p.fimDoCicloISO)}
                  {p.diasDesdeOFim > 0
                    ? ` (${p.diasDesdeOFim} ${p.diasDesdeOFim === 1 ? "dia" : "dias"})`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEscolhido(p)}
                disabled={confirmarMutacao.isPending}
                className="min-h-11 rounded-md border border-border px-4 text-sm font-semibold hover:bg-muted disabled:opacity-50"
              >
                Avaliar e confirmar
              </button>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog
        open={!!escolhido}
        onOpenChange={(aberto) => !aberto && !confirmarMutacao.isPending && setEscolhido(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Confirmar{" "}
              {escolhido?.marco === "avaliacao_faixa" ? "a troca de faixa" : "o novo grau"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {escolhido?.nome} passa de {escolhido?.rotuloAtual} para {escolhido?.rotuloAlvo}. O
              registro leva a data de hoje e o seu nome, e o aluno recebe um aviso.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {escolhido && <FaixaDoAluno faixa={escolhido.alvo.faixa} grau={escolhido.alvo.grau} />}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={confirmarMutacao.isPending}>Ainda não</AlertDialogCancel>
            <AlertDialogAction
              disabled={confirmarMutacao.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (escolhido && !confirmarMutacao.isPending) confirmarMutacao.mutate(escolhido);
              }}
            >
              {confirmarMutacao.isPending ? "Registrando…" : "Confirmar graduação"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
