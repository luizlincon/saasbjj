import { Award } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { BELT_SWATCH, beltLabel, type Belt } from "@/lib/checkmat";
import type { Evolucao } from "@/lib/frequencia/evolucao";
import { descreverEvolucao } from "@/lib/frequencia/exibicao";

/**
 * Evolução do aluno até a próxima faixa: faixa atual, barra de progresso, aulas feitas/necessárias e presenças no
 * ano. Sem regra de graduação cadastrada, mostra só as presenças. Usado no painel do aluno e na ficha da equipe.
 */
export function CartaoEvolucao({
  titulo = "Sua evolução",
  belt,
  degree,
  evolucao,
  presencasNoAno,
}: {
  titulo?: string;
  belt: Belt;
  degree: number;
  evolucao: Evolucao;
  presencasNoAno: number;
}) {
  const d = descreverEvolucao(evolucao);

  return (
    <div className="rounded-md border border-border bg-background p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="eyebrow text-muted-foreground">{titulo}</p>
        {d.pronto && (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-accent">
            <Award className="h-3.5 w-3.5" /> Pronto para a próxima faixa
          </span>
        )}
      </div>

      <div className="mt-3 flex items-center gap-3">
        <span
          className="h-8 w-2.5 shrink-0 rounded-full border border-border"
          style={{ backgroundColor: BELT_SWATCH[belt] }}
          aria-hidden
        />
        <div className="min-w-0">
          <p className="text-sm font-semibold">{beltLabel(belt, degree)}</p>
          {d.temMeta && d.proximaFaixa && (
            <p className="text-xs text-muted-foreground">
              Próxima faixa: {beltLabel(d.proximaFaixa)}
            </p>
          )}
        </div>
      </div>

      {d.temMeta && (
        <div className="mt-4">
          <Progress
            value={d.percentual}
            aria-label={`Progresso até a próxima faixa: ${d.percentual}%`}
            className="h-2.5"
          />
          <div className="mt-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="num text-sm font-semibold">{d.aulas}</p>
            <p className="num text-xs text-muted-foreground">{d.percentual}%</p>
          </div>
          {d.situacao && <p className="mt-1 text-xs text-muted-foreground">{d.situacao}</p>}
        </div>
      )}

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 text-sm">
        {!d.temMeta && (
          <div>
            <dt className="text-xs text-muted-foreground">Desde a última faixa</dt>
            <dd className="num font-semibold">{d.aulas}</dd>
          </div>
        )}
        <div>
          <dt className="text-xs text-muted-foreground">Presenças no ano</dt>
          <dd className="num font-semibold">{presencasNoAno}</dd>
        </div>
      </dl>
    </div>
  );
}
