import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/Logo";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { linkDoAfiliado, type StatusIndicacao } from "@/lib/afiliados";
import { dateBR, money } from "@/lib/format";
import { painelDoAfiliadoFn } from "@/services/afiliados-publico.functions";

/**
 * Painel do afiliado, aberto pelo link secreto que a administração/cadastro entregou (sem login). Mostra o link de indicação,
 * quantas pessoas clicaram, quantas compraram (pagaram a 1ª mensalidade) e a comissão. Do aluno só aparece o primeiro nome.
 */
export const Route = createFileRoute("/afiliado-painel")({
  validateSearch: (s: Record<string, unknown>): { t?: string } => (typeof s["t"] === "string" ? { t: s["t"].slice(0, 80) } : {}),
  head: () => ({
    meta: [
      { title: "Painel do afiliado — FlowFight Academy" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: PainelDoAfiliado,
});

// O afiliado vê palavras simples; "revisar" é assunto interno da administração.
const ROTULO: Record<StatusIndicacao, string> = { aguardando: "Cadastrou, ainda não pagou", liberada: "Comprou · a receber", paga: "Comprou · pago a você", cancelada: "Cancelada", revisar: "Em análise" };
const TOM: Record<StatusIndicacao, Tone> = { aguardando: "muted", liberada: "warning", paga: "success", cancelada: "muted", revisar: "muted" };

function PainelDoAfiliado() {
  const { t } = Route.useSearch();
  const buscar = useServerFn(painelDoAfiliadoFn);
  const { data, isLoading } = useQuery({ queryKey: ["afiliado-painel", t], enabled: !!t, retry: false, refetchOnWindowFocus: true, queryFn: () => buscar({ data: { token: t! } }) });

  const copiar = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não consegui copiar. Selecione o link e copie à mão.");
    }
  };

  return (
    <div className="min-h-dvh bg-background px-4 py-10 text-foreground">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex justify-center">
          <Logo variant="light" />
        </div>

        {!t || (!isLoading && (!data || !data.ok)) ? (
          <div className="space-y-2 rounded-xl border border-border bg-card p-6 text-center">
            <h1 className="font-display text-2xl">Link inválido</h1>
            <p className="text-sm text-muted-foreground">{data && !data.ok ? data.erro : "Peça à administração da FlowFight o link do seu painel."}</p>
          </div>
        ) : isLoading || !data || !data.ok ? (
          <Skeleton className="h-64" />
        ) : (
          (() => {
            const p = data.painel;
            const link = linkDoAfiliado(data.site, p.codigo);
            return (
              <>
                <div>
                  <h1 className="font-display text-2xl">Olá, {p.nome.split(" ")[0]}!</h1>
                  <p className="text-sm text-muted-foreground">Seu painel de afiliado. Você ganha {p.percentual}% da 1ª mensalidade de cada pessoa nova que se matricular pelo seu link.</p>
                </div>

                {p.situacao === "pendente" && (
                  <div className="rounded-xl border border-border bg-card p-5">
                    <StatusPill tone="warning">Aguardando aprovação</StatusPill>
                    <p className="mt-2 text-sm text-muted-foreground">A administração ainda vai analisar o seu cadastro. Assim que for aprovado, o seu link de indicação aparece aqui. Guarde esta página.</p>
                  </div>
                )}
                {p.situacao === "recusado" && (
                  <div className="rounded-xl border border-border bg-card p-5">
                    <StatusPill tone="danger">Cadastro não aprovado</StatusPill>
                    {p.motivoRecusa && <p className="mt-2 text-sm text-muted-foreground">{p.motivoRecusa}</p>}
                  </div>
                )}

                {p.situacao === "aprovado" && (
                  <>
                    {!p.ativo && <p className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">Seu link está pausado no momento: novas indicações não estão sendo contadas. Fale com a administração.</p>}
                    <div className="space-y-2 rounded-xl border border-border bg-card p-5">
                      <p className="text-sm font-medium">Seu link de indicação</p>
                      <p className="break-all text-sm text-muted-foreground">{link}</p>
                      <Button variant="outline" size="sm" onClick={() => void copiar(link)}>
                        <Copy className="mr-1.5 h-3.5 w-3.5" /> Copiar link
                      </Button>
                    </div>

                    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <Numero rotulo="Pessoas que clicaram" valor={String(p.cliques.pessoas)} />
                      <Numero rotulo="Cadastros" valor={String(p.resumo.indicados)} />
                      <Numero rotulo="Compraram" valor={String(p.resumo.compraram)} destaque />
                      <Numero rotulo="A receber" valor={money(p.resumo.aPagar)} destaque={p.resumo.aPagar > 0} />
                    </dl>
                    <p className="text-xs text-muted-foreground">
                      “Compraram” = pessoas que pagaram a 1ª mensalidade. Já recebido por você: {money(p.resumo.pago)}. A comissão é paga por Pix pela administração.
                    </p>

                    <div className="overflow-x-auto rounded-xl border border-border bg-card">
                      {p.indicacoes.length === 0 ? (
                        <p className="p-5 text-sm text-muted-foreground">Ninguém se cadastrou pelo seu link ainda. Compartilhe o link acima!</p>
                      ) : (
                        <table className="w-full text-sm">
                          <thead className="bg-background/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2">Pessoa</th>
                              <th className="px-3 py-2">Situação</th>
                              <th className="px-3 py-2">Comissão</th>
                              <th className="px-3 py-2">Data</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {p.indicacoes.map((i, n) => (
                              <tr key={`${i.em}-${n}`}>
                                <td className="px-3 py-2">{i.primeiroNome}</td>
                                <td className="px-3 py-2">
                                  <StatusPill tone={TOM[i.status]}>{ROTULO[i.status]}</StatusPill>
                                </td>
                                <td className="px-3 py-2">{i.valorComissao === null ? "—" : money(i.valorComissao)}</td>
                                <td className="whitespace-nowrap px-3 py-2">{dateBR(i.em)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </>
                )}
              </>
            );
          })()
        )}
      </div>
    </div>
  );
}

function Numero({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className={destaque ? "text-2xl font-semibold" : "text-2xl"}>{valor}</dd>
    </div>
  );
}
