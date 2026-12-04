import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerFn } from "@tanstack/react-start";
import { useAuth } from "@/hooks/useAuth";
import { pagamentosFeitosFn } from "@/services/aluno-area.functions";
import { dateBR, money } from "@/lib/format";
import { diaDoPagamento, rotuloForma, valorPago } from "@/lib/pagamentos-feitos";

/**
 * Histórico do que o aluno (ou o responsável, por todos os dependentes) já pagou. Vem do servidor, já filtrado pela pessoa e seus dependentes. Só mostra cobranças `pago`; estorno e cancelamento ficam de fora.
 */
export function PagamentosFeitos() {
  const buscar = useServerFn(pagamentosFeitosFn);
  const { user } = useAuth();
  const { data, isPending, isError } = useQuery({
    queryKey: ["pagamentos-feitos", user?.id],
    enabled: !!user?.id,
    queryFn: () => buscar(),
  });

  const varios = new Set((data ?? []).map((c) => c.student_id)).size > 1;

  return (
    <section aria-labelledby="pagamentos-feitos" className="mt-8">
      <h2 id="pagamentos-feitos" className="mb-3 font-display text-xl">
        Pagamentos feitos
      </h2>
      {isPending && !isError ? (
        <Skeleton className="h-24 w-full" />
      ) : isError ? (
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Não consegui carregar o histórico agora. Atualize a página em instantes.</p>
      ) : !data?.length ? (
        <p className="rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">Quando você pagar uma mensalidade, ela aparece aqui.</p>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
          {data.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{c.description ?? "Mensalidade"}</p>
                <p className="text-xs text-muted-foreground">
                  Pago em {dateBR(diaDoPagamento(c))} · {rotuloForma(c.payment_method)}
                  {varios && c.students?.full_name ? ` · ${c.students.full_name}` : ""}
                </p>
              </div>
              <span className="num text-sm font-semibold">{money(valorPago(c))}</span>
              {c.invoice_url && (
                <a
                  href={c.invoice_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary underline-offset-4 hover:underline"
                  aria-label={`Ver comprovante do pagamento de ${c.description ?? "mensalidade"} (abre em outra aba)`}
                >
                  Comprovante
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
