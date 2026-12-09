import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CheckCircle2, Hourglass, Target } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { TOKEN_TAMANHO } from "@/lib/quest-desafios";
import { barramentoDoJogo } from "@/lib/quest-engine";
import { aprovarDesafioFn, concluirDesafioFn } from "@/services/quest-desafios.functions";
import type { DesafioDoAluno } from "@/services/quest-desafios.server";
import type { ResultadoDaAprovacao } from "@/services/quest-desafios.server";

/** Texto para cada motivo de recusa. Nunca revela dígitos do telefone cadastrado. */
export function mensagemDaRecusa(r: Extract<ResultadoDaAprovacao, { ok: false }>): string {
  switch (r.motivo) {
    case "token_invalido":
      return r.restantes > 0 ? `TOKEN incorreto. Você ainda tem ${r.restantes} ${r.restantes === 1 ? "tentativa" : "tentativas"}.` : "TOKEN incorreto. Aguarde um pouco para tentar de novo.";
    case "bloqueado":
      return "Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.";
    case "sem_telefone":
      return "O celular do responsável ainda não está cadastrado. Peça à recepção para cadastrar.";
    case "nao_concluido":
      return "Primeiro a criança precisa marcar que fez o desafio.";
    case "expirado":
      return "Este desafio já acabou. Logo vem outro!";
    case "ja_aprovado":
      return "Este desafio já foi aprovado.";
  }
}

/** Desafio Kids do dia: ler a orientação, marcar "fiz!" e o responsável aprovar com o TOKEN. */
export function DesafioDoDia({ desafio }: { desafio: DesafioDoAluno }) {
  const qc = useQueryClient();
  const concluir = useServerFn(concluirDesafioFn);
  const aprovar = useServerFn(aprovarDesafioFn);
  const [token, setToken] = useState("");
  const [recusa, setRecusa] = useState<string | null>(null);

  const atualizar = () => qc.invalidateQueries({ queryKey: ["checkmat-quest"] });

  const marcarFeito = useMutation({
    mutationFn: () => concluir({ data: { desafioId: desafio.id } }),
    onSuccess: () => {
      toast.success("Boa! Agora peça para o responsável aprovar.");
      void atualizar();
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível marcar agora."),
  });

  const aprovarComToken = useMutation({
    mutationFn: () => aprovar({ data: { desafioId: desafio.id, token } }),
    onSuccess: (r) => {
      if (r.ok) {
        setRecusa(null);
        setToken("");
        toast.success(`Desafio aprovado! +${r.gas} GÁS`);
        barramentoDoJogo.emitir("MISSION_COMPLETED", { quantidade: r.gas, chave: `desafio:${desafio.id}` });
        void atualizar();
        return;
      }
      setRecusa(mensagemDaRecusa(r));
      setToken("");
      if (r.motivo === "ja_aprovado" || r.motivo === "expirado") void atualizar();
    },
    onError: (e: Error) => setRecusa(e.message || "Não foi possível aprovar agora."),
  });

  const aprovado = desafio.status === "aprovado";
  const esperando = desafio.status === "concluido";

  return (
    <section className={`rounded-xl border p-4 ${aprovado ? "border-emerald-500/50 bg-emerald-500/5" : "border-[#B99A5B]/50 bg-[#B99A5B]/5"}`}>
      <div className="flex items-center gap-2">
        {aprovado ? <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden /> : esperando ? <Hourglass className="h-4 w-4 text-[#B99A5B]" aria-hidden /> : <Target className="h-4 w-4 text-[#B99A5B]" aria-hidden />}
        <p className="eyebrow text-muted-foreground">{aprovado ? "Desafio cumprido" : "Desafio da Progressive"}</p>
      </div>
      <h2 className="mt-1 font-display text-xl">{desafio.titulo}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{desafio.orientacao}</p>

      {aprovado ? (
        <p className="mt-3 text-sm font-semibold text-emerald-400">+{desafio.gas} GÁS conquistados. Parabéns!</p>
      ) : esperando ? (
        <form
          className="mt-4 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            setRecusa(null);
            aprovarComToken.mutate();
          }}
        >
          <p className="text-sm">Feito! Agora o responsável confirma aqui.</p>
          {desafio.tokenPossivel ? (
            <>
              <label htmlFor={`token-${desafio.id}`} className="block text-xs text-muted-foreground">
                TOKEN do responsável: os {TOKEN_TAMANHO} últimos dígitos do celular cadastrado
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id={`token-${desafio.id}`}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={TOKEN_TAMANHO}
                  value={token}
                  onChange={(e) => setToken(e.target.value.replace(/\D/g, "").slice(0, TOKEN_TAMANHO))}
                  placeholder="0000"
                  className="num h-10 w-28 rounded-md border border-border bg-background px-3 text-center text-lg tracking-[0.4em] outline-none focus:border-[#B99A5B]"
                />
                <Button type="submit" disabled={token.length !== TOKEN_TAMANHO || aprovarComToken.isPending}>
                  {aprovarComToken.isPending ? "Aprovando..." : "Aprovar"}
                </Button>
              </div>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">O celular do responsável ainda não está cadastrado. Peça à recepção para cadastrar.</p>
          )}
          {recusa && (
            <p role="alert" className="text-sm text-destructive">
              {recusa}
            </p>
          )}
        </form>
      ) : (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={() => marcarFeito.mutate()} disabled={marcarFeito.isPending}>
            {marcarFeito.isPending ? "Salvando..." : "Fiz!"}
          </Button>
          <span className="text-xs text-muted-foreground">Vale {desafio.gas} GÁS quando o responsável aprovar.</span>
        </div>
      )}
    </section>
  );
}
