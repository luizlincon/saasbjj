import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import {
  EFEITO_DOS_PARAMETROS,
  LIMITES_DOS_PARAMETROS,
  normalizarParametros,
  paraLinhaDoBanco,
  PARAMETROS_PADRAO,
  problemasDosParametros,
  TEMPORADAS_ACEITAS,
  type ParametrosDoQuest,
} from "@/lib/quest-parametros";

// As tabelas do Quest ainda não estão em `types.ts` (gerado): a administração acessa pela regra de linha (RLS: só admin escreve).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as { from: (t: string) => any };

const campo =
  "h-9 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";
const CHAVE = ["quest-admin", "parametros"];

const iguais = (a: ParametrosDoQuest, b: ParametrosDoQuest) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Parâmetros centrais do jogo. Cada mudança fica na auditoria (quem, quando, antes e depois). O que NÃO está aqui é de propósito: a idade de
 * corte Kids/adulto (a mesma das faixas), os 4 graus por faixa e os pontos do ranking (mudar no meio de uma temporada reescreveria a disputa).
 */
export function ParametrosAdmin() {
  const qc = useQueryClient();
  const [p, setP] = useState<ParametrosDoQuest>(PARAMETROS_PADRAO);

  const { data, isPending, isError } = useQuery({
    queryKey: CHAVE,
    queryFn: async () => {
      const { data: linha, error } = await db.from("quest_parametros").select("*").maybeSingle();
      if (error) throw error;
      return (linha ?? null) as Record<string, unknown> | null;
    },
  });
  const salvo = normalizarParametros(data);
  useEffect(() => {
    if (!isPending && !isError) setP(normalizarParametros(data));
  }, [data, isPending, isError]);

  const salvar = useMutation({
    mutationFn: async () => {
      const erros = problemasDosParametros(p);
      if (erros.length > 0) throw new Error(erros[0]);
      const { error } = await db
        .from("quest_parametros")
        .update(paraLinhaDoBanco(p))
        .eq("id", true);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Parâmetros salvos. A mudança chega ao jogo em até 1 minuto.");
      void qc.invalidateQueries({ queryKey: CHAVE });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível salvar."),
  });

  if (isPending && !isError) return <Skeleton className="h-64 w-full" />;
  if (isError) {
    return (
      <section className="rounded-lg border border-dashed border-border bg-card p-5">
        <h2 className="font-display text-xl">Parâmetros do jogo</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Os parâmetros ainda não foram ativados. Aplique a migration 20261205160000_quest_admin no
          banco para liberar esta área. Enquanto isso, o jogo usa os valores de sempre.
        </p>
      </section>
    );
  }

  const L = LIMITES_DOS_PARAMETROS;
  const numero = (valor: string) => (valor === "" ? Number.NaN : Number(valor));
  const erros = problemasDosParametros(p);
  const mudou = !iguais(p, salvo);
  const Dica = ({ chave }: { chave: keyof ParametrosDoQuest }) => (
    <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">
      {EFEITO_DOS_PARAMETROS[chave]}
    </span>
  );

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <h2 className="font-display text-xl">Parâmetros do jogo</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Cada mudança fica registrada na aba Auditoria, com quem fez e os valores de antes e depois.
      </p>

      <form
        className="mt-4 grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          salvar.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="text-sm">
            GÁS por presença
            <input
              className={campo}
              type="number"
              min={L.gasPorPresenca.min}
              max={L.gasPorPresenca.max}
              value={Number.isNaN(p.gasPorPresenca) ? "" : p.gasPorPresenca}
              onChange={(e) => setP({ ...p, gasPorPresenca: numero(e.target.value) })}
            />
            <Dica chave="gasPorPresenca" />
          </label>
          <label className="text-sm">
            Meses de cada ciclo de graduação
            <input
              className={campo}
              type="number"
              min={L.mesesPorCiclo.min}
              max={L.mesesPorCiclo.max}
              value={Number.isNaN(p.mesesPorCiclo) ? "" : p.mesesPorCiclo}
              onChange={(e) => setP({ ...p, mesesPorCiclo: numero(e.target.value) })}
            />
            <Dica chave="mesesPorCiclo" />
          </label>
          <label className="text-sm">
            Duração da temporada do ranking
            <select
              className={campo}
              value={p.temporadaMeses}
              onChange={(e) => setP({ ...p, temporadaMeses: Number(e.target.value) })}
            >
              {TEMPORADAS_ACEITAS.map((m) => (
                <option key={m} value={m}>
                  {m} meses
                </option>
              ))}
            </select>
            <Dica chave="temporadaMeses" />
          </label>
          <label className="text-sm">
            Posições na lista do ranking
            <input
              className={campo}
              type="number"
              min={L.rankingTamanho.min}
              max={L.rankingTamanho.max}
              value={Number.isNaN(p.rankingTamanho) ? "" : p.rankingTamanho}
              onChange={(e) => setP({ ...p, rankingTamanho: numero(e.target.value) })}
            />
            <Dica chave="rankingTamanho" />
          </label>
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-1"
            checked={p.rankingKidsAtivo}
            onChange={(e) => setP({ ...p, rankingKidsAtivo: e.target.checked })}
          />
          <span>
            Ranking Kids ligado
            <Dica chave="rankingKidsAtivo" />
          </span>
        </label>

        {erros.length > 0 && (
          <ul className="list-disc pl-5 text-sm text-destructive" role="alert">
            {erros.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={!mudou || erros.length > 0 || salvar.isPending}>
            {salvar.isPending ? "Salvando..." : "Salvar parâmetros"}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!mudou || salvar.isPending}
            onClick={() => setP(salvo)}
          >
            Descartar mudanças
          </Button>
        </div>
      </form>

      <div className="mt-5 rounded-md border border-border bg-background/60 p-3 text-xs text-muted-foreground">
        <p className="font-semibold text-foreground">O que não é parâmetro, de propósito</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4">
          <li>
            Idade de corte Kids/adulto (16 anos): é a mesma das faixas, mudar só no ranking criaria
            inconsistência.
          </li>
          <li>Os 4 graus por faixa.</li>
          <li>
            Os pontos do ranking (10 por treino e os bônus): mudar no meio de uma temporada
            reescreveria a disputa.
          </li>
        </ul>
      </div>
    </section>
  );
}
