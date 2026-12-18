import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { linkParaAnuncio, PERIODOS, taxa, type PeriodoEmDias } from "@/lib/funil";
import { money } from "@/lib/format";
import { funilTrafegoFn } from "@/services/trafego-pago.functions";

const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1).replace(".", ",")}%`);
const reais = (v: number | null) => (v === null ? "—" : money(v));

function Indicador({ rotulo, valor, detalhe }: { rotulo: string; valor: string; detalhe?: string }) {
  return (
    <div className="rounded-lg border border-border bg-background p-3">
      <p className="text-xs text-muted-foreground">{rotulo}</p>
      <p className="mt-1 font-display text-2xl tabular-nums">{valor}</p>
      {detalhe && <p className="mt-0.5 text-xs text-muted-foreground">{detalhe}</p>}
    </div>
  );
}

/** Funil de vendas do tráfego pago: de onde vêm os alunos, quantos chegam a cada etapa e quanto custa cada um. Leitura pura. */
export function FunilDeVendas() {
  const [dias, setDias] = useState<PeriodoEmDias>(30);
  const buscar = useServerFn(funilTrafegoFn);
  const { data, isPending, isError } = useQuery({ queryKey: ["trafego-funil", dias], queryFn: () => buscar({ data: { dias } }), staleTime: 60_000 });

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não consegui copiar. Selecione o link e copie à mão.");
    }
  };

  return (
    <section className="space-y-4 rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl">Funil de vendas</h2>
          <p className="text-sm text-muted-foreground">Anúncio → visita → aula experimental → matrícula → 1ª mensalidade paga.</p>
        </div>
        <div role="group" aria-label="Período" className="flex gap-1">
          {PERIODOS.map((p) => (
            <Button key={p} size="sm" variant={dias === p ? "default" : "outline"} onClick={() => setDias(p)}>
              {p} dias
            </Button>
          ))}
        </div>
      </div>

      {isPending ? (
        <Skeleton className="h-48 w-full" />
      ) : isError || !data ? (
        <p className="text-sm text-muted-foreground">Não consegui carregar o funil agora. Tente de novo em instantes.</p>
      ) : (
        <>
          {data.avisos.map((a) => (
            <p key={a} role="status" className="rounded-md border border-border bg-background p-3 text-sm text-muted-foreground">{a}</p>
          ))}

          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Indicador rotulo="Visitantes" valor={String(data.totais.visitantes)} detalhe={`${data.visitasDeAnuncio} por clique de anúncio`} />
            <Indicador rotulo="Aulas experimentais" valor={String(data.totais.leads)} detalhe={`${pct(taxa(data.totais.leads, data.totais.visitantes))} dos visitantes`} />
            <Indicador rotulo="Matrículas iniciadas" valor={String(data.totais.iniciadas)} detalhe={`${pct(taxa(data.totais.iniciadas, data.totais.visitantes))} dos visitantes`} />
            <Indicador rotulo="Pagaram a 1ª mensalidade" valor={String(data.totais.pagantes)} detalhe={`${pct(taxa(data.totais.pagantes, data.totais.iniciadas))} das iniciadas`} />
            <Indicador rotulo="Receita da 1ª mensalidade" valor={money(data.totais.receita)} />
          </div>

          {data.gasto?.situacao === "ok" ? (
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Indicador rotulo="Gasto no Meta" valor={reais(data.gasto.total)} />
              <Indicador rotulo="Custo por aula experimental" valor={reais(data.gasto.porMeta.cpl)} />
              <Indicador rotulo="Custo por matrícula iniciada" valor={reais(data.gasto.porMeta.custoPorIniciada)} />
              <Indicador rotulo="Custo por aluno pagante (CAC)" valor={reais(data.gasto.porMeta.cac)} />
              <Indicador rotulo="Retorno (receita ÷ gasto)" valor={data.gasto.porMeta.roas === null ? "—" : `${data.gasto.porMeta.roas.toFixed(2).replace(".", ",")}x`} />
            </div>
          ) : (
            <p className="rounded-md border border-dashed border-border p-3 text-sm text-muted-foreground">{data.gasto?.mensagem ?? "Conecte o Meta Ads para ver o gasto."}</p>
          )}
          {data.gasto?.situacao === "ok" && data.gasto.semCorrespondencia > 0 && (
            <p className="text-xs text-muted-foreground">
              {money(data.gasto.semCorrespondencia)} de gasto são de campanhas que não aparecem no funil abaixo (sem visita ainda, ou o nome do anúncio é diferente do <code>utm_campaign</code>).
            </p>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Campanha</th>
                  <th className="px-2 text-right font-medium">Visitas</th>
                  <th className="px-2 text-right font-medium">Aulas exp.</th>
                  <th className="px-2 text-right font-medium">Matrículas</th>
                  <th className="px-2 text-right font-medium">Pagaram</th>
                  <th className="px-2 text-right font-medium">Receita</th>
                  <th className="px-2 text-right font-medium">Gasto</th>
                  <th className="pl-2 text-right font-medium">CAC</th>
                </tr>
              </thead>
              <tbody>
                {data.linhas.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-muted-foreground">Ainda não há dados neste período. Use o link com os parâmetros abaixo nos anúncios.</td>
                  </tr>
                ) : (
                  data.linhas.map((l) => (
                    <tr key={l.campanha} className="border-b border-border/60">
                      <td className="max-w-[16rem] truncate py-2 pr-3 font-medium" title={l.campanha}>{l.campanha}</td>
                      <td className="px-2 text-right tabular-nums">{l.visitantes}</td>
                      <td className="px-2 text-right tabular-nums">{l.leads}</td>
                      <td className="px-2 text-right tabular-nums">{l.iniciadas}</td>
                      <td className="px-2 text-right tabular-nums">{l.pagantes}</td>
                      <td className="px-2 text-right tabular-nums">{money(l.receita)}</td>
                      <td className="px-2 text-right tabular-nums">{reais(l.gasto)}</td>
                      <td className="pl-2 text-right tabular-nums">{l.gasto !== null && l.pagantes > 0 ? reais(l.gasto / l.pagantes) : "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="space-y-2 rounded-lg border border-border bg-background p-4">
            <h3 className="text-sm font-medium">Como marcar os anúncios</h3>
            <p className="text-xs text-muted-foreground">
              Cole estes links no campo "URL do site" de cada anúncio. O Meta troca <code>{"{{campaign.name}}"}</code> e <code>{"{{ad.name}}"}</code> pelos nomes de verdade, e é por isso que o funil separa por campanha e junta o gasto.
            </p>
            {(["/aula-experimental", "/matricula"] as const).map((c) => {
              const link = linkParaAnuncio(data.site, c, data.academiaSlug);
              return (
                <div key={c} className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 flex-1 break-all text-xs text-muted-foreground">{link}</p>
                  <Button type="button" variant="outline" size="sm" onClick={() => void copiar(link)}>
                    <Copy className="mr-1.5 h-3.5 w-3.5" /> Copiar
                  </Button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
