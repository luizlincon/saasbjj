import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Copy, ShoppingBag } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/useAuth";
import { dateBR, money } from "@/lib/format";
import { entrarNaListaFn, listasDoAlunoFn } from "@/services/compra-coletiva.functions";

export const Route = createFileRoute("/_authenticated/compra-coletiva")({
  head: () => ({
    meta: [
      { title: "Compra coletiva — Progressive BJJ" },
      { name: "description", content: "Listas de compra coletiva da academia: pague por PIX e entre na lista." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CompraColetivaPage,
});

/** A regra global `.app-premium button.border` apaga o fundo das classes do Tailwind: a opção escolhida precisa de estilo em linha para continuar visível. */
const ESCOLHIDO = { backgroundColor: "var(--foreground)", color: "var(--background)", borderColor: "var(--foreground)" } as const;

interface Pix {
  paymentId: string;
  valor: number;
  pixQrCode: string | null;
  pixCopyPaste: string | null;
  invoiceUrl: string | null;
}

function CompraColetivaPage() {
  const { user } = useAuth();
  const buscar = useServerFn(listasDoAlunoFn);
  const { data, isPending, isError } = useQuery({
    queryKey: ["compra-coletiva", user?.id],
    enabled: !!user?.id,
    queryFn: () => buscar(),
    // Com PIX aguardando, confere a cada 4 s para o cartão virar "Você está na lista" logo depois do pagamento.
    refetchInterval: (q) => (q.state.data?.listas.some((l) => l.meusPedidos.some((p) => p.status === "aguardando_pagamento")) ? 4_000 : 15_000),
  });

  return (
    <AppShell>
      <PageHeader title="Compra coletiva" description="Peças feitas em lote: quando a lista bate o mínimo de pagamentos, a academia faz o pedido de todo mundo de uma vez." />
      {isPending && !isError ? (
        <Skeleton className="h-48 w-full" />
      ) : isError ? (
        <EmptyState title="Não consegui carregar as listas" description="Atualize a página em instantes. Se continuar, fale com a recepção." />
      ) : !data?.listas.length ? (
        <EmptyState title="Nenhuma lista aberta agora" description="Quando a academia abrir uma lista de compra coletiva, ela aparece aqui." />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {data.listas.map((l) => (
            <CartaoDaLista key={l.id} lista={l} alunos={data.alunos} />
          ))}
        </div>
      )}
    </AppShell>
  );
}

type Dados = Awaited<ReturnType<typeof listasDoAlunoFn>>;

function CartaoDaLista({ lista, alunos }: { lista: Dados["listas"][number]; alunos: Dados["alunos"] }) {
  const qc = useQueryClient();
  const entrar = useServerFn(entrarNaListaFn);
  const [alunoId, setAlunoId] = useState(alunos[0]?.id ?? "");
  const [tamanho, setTamanho] = useState("");
  const [modelo, setModelo] = useState("");
  const temModelos = lista.modelos.length > 0;
  const precoMostrado = lista.modelos.find((m) => m.nome === modelo)?.preco ?? lista.preco;
  const [pix, setPix] = useState<Pix | null>(null);
  useEffect(() => {
    if (!alunoId && alunos[0]) setAlunoId(alunos[0].id);
  }, [alunos, alunoId]);

  const meu = lista.meusPedidos.find((p) => p.studentId === alunoId && (p.status === "pago" || p.status === "aguardando_pagamento"));
  const progresso = Math.min(100, Math.round((lista.pagos / lista.minimo) * 100));

  const comprar = useMutation({
    mutationFn: () => entrar({ data: { listaId: lista.id, studentId: alunoId, tamanho: lista.tamanhos.length > 0 ? tamanho : null, modelo: temModelos ? modelo : null } }),
    onSuccess: (r) => {
      setPix({ paymentId: r.paymentId, valor: r.valor, pixQrCode: r.pixQrCode, pixCopyPaste: r.pixCopyPaste, invoiceUrl: r.invoiceUrl });
      void qc.invalidateQueries({ queryKey: ["compra-coletiva"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível gerar o PIX."),
  });

  // Quando o PIX é pago, a lista recarrega sozinha (refetch de 15 s) e o cartão passa a mostrar "Você está na lista".
  useEffect(() => {
    if (meu?.status === "pago") setPix(null);
  }, [meu?.status]);

  return (
    <article className="border border-border p-5">
      {lista.imagemUrl && <img src={lista.imagemUrl} alt={lista.titulo} className="mb-4 max-h-64 w-full object-contain" />}
      <h2 className="font-display text-2xl">{lista.titulo}</h2>
      {lista.descricao && <p className="mt-1 text-sm text-muted-foreground">{lista.descricao}</p>}
      <p className="mt-3 text-2xl font-semibold">
        {temModelos && !modelo ? <span className="mr-1 text-sm font-normal text-muted-foreground">a partir de</span> : null}
        {money(precoMostrado)}
      </p>

      <div className="mt-4">
        <div className="flex justify-between text-sm">
          <span>
            <strong>{lista.pagos}</strong> de {lista.minimo} pagos
          </span>
          <span className="text-muted-foreground">{lista.atingiuMinimo ? "Mínimo atingido" : `faltam ${lista.faltam}`}</span>
        </div>
        <div className="mt-1 h-2 w-full bg-muted" role="progressbar" aria-valuenow={lista.pagos} aria-valuemin={0} aria-valuemax={lista.minimo}>
          <div className="h-full bg-foreground" style={{ width: `${progresso}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Prazo: {dateBR(lista.dataLimite)}. Vale a ordem do pagamento.</p>
      </div>

      {lista.status === "fechada" ? (
        <p className="mt-4 border border-border p-3 text-sm">Lista fechada: o pedido foi feito. A academia avisa quando chegar.</p>
      ) : meu?.status === "pago" ? (
        <p className="mt-4 border border-emerald-600/50 bg-emerald-600/10 p-3 text-sm">
          Você está na lista{meu.posicao ? ` (posição ${meu.posicao})` : ""}{meu.modelo ? ` · ${meu.modelo}` : ""}{meu.tamanho ? ` · tamanho ${meu.tamanho}` : ""}. Pagamento confirmado.
        </p>
      ) : !lista.aceitaPedidos ? (
        <p className="mt-4 text-sm text-muted-foreground">{lista.motivo}</p>
      ) : pix ? (
        <div className="mt-4 flex flex-col items-center gap-3 border border-border p-4 text-sm">
          <p>
            Pague <strong>{money(pix.valor)}</strong> por PIX. Assim que o pagamento cair, você entra na lista (esta tela atualiza sozinha, sem precisar sair).
          </p>
          {pix.pixQrCode ? <img src={`data:image/png;base64,${pix.pixQrCode}`} alt="QR Code PIX" className="h-56 w-56 bg-white p-2" /> : <p className="text-muted-foreground">QR Code indisponível. Use o copia e cola.</p>}
          {pix.pixCopyPaste && (
            <div className="w-full">
              <Input readOnly value={pix.pixCopyPaste} className="font-mono text-[10px]" aria-label="PIX copia e cola" />
              <Button type="button" variant="outline" className="mt-2 w-full rounded-none" onClick={() => navigator.clipboard.writeText(pix.pixCopyPaste ?? "").then(() => toast.success("Código copiado."), () => toast.error("Não consegui copiar."))}>
                <Copy className="mr-2 h-4 w-4" /> Copiar código PIX
              </Button>
            </div>
          )}
          {pix.invoiceUrl && (
            <a href={pix.invoiceUrl} target="_blank" rel="noreferrer" className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
              Abrir fatura
            </a>
          )}
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          {meu?.status === "aguardando_pagamento" && <p className="text-sm text-muted-foreground">Você já gerou um PIX e ele ainda não foi pago. Gerar de novo troca o anterior.</p>}
          {alunos.length > 1 && (
            <label className="block text-sm">
              <span className="font-medium">Para quem?</span>
              <select value={alunoId} onChange={(e) => setAlunoId(e.target.value)} className="mt-1 h-11 w-full border border-input bg-background px-3">
                {alunos.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.nome}
                  </option>
                ))}
              </select>
            </label>
          )}
          {temModelos && (
            <div>
              <span className="text-sm font-medium">Modelo</span>
              <div className="mt-1 grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Modelo">
                {lista.modelos.map((m) => (
                  <button key={m.nome} type="button" role="radio" aria-checked={modelo === m.nome} onClick={() => setModelo(m.nome)} style={modelo === m.nome ? ESCOLHIDO : undefined} className="min-h-12 border border-border px-3 py-2 text-left text-sm hover:border-foreground">
                    <span className="block font-medium">{m.nome}</span>
                    <span className="block">{money(m.preco)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {lista.tamanhos.length > 0 && (
            <div>
              <span className="text-sm font-medium">Tamanho</span>
              <div className="mt-1 flex flex-wrap gap-2" role="radiogroup" aria-label="Tamanho">
                {lista.tamanhos.map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={tamanho === t} onClick={() => setTamanho(t)} style={tamanho === t ? ESCOLHIDO : undefined} className="min-h-11 min-w-12 border border-border px-3 text-sm font-medium hover:border-foreground">
                    {t}
                  </button>
                ))}
              </div>
            </div>
          )}
          <Button type="button" disabled={comprar.isPending || !alunoId || (lista.tamanhos.length > 0 && !tamanho) || (temModelos && !modelo)} onClick={() => comprar.mutate()} className="min-h-12 w-full rounded-none text-base font-bold">
            <ShoppingBag className="mr-2 h-5 w-5" /> {comprar.isPending ? "Gerando PIX…" : `Entrar na lista e pagar ${money(precoMostrado)}`}
          </Button>
        </div>
      )}
    </article>
  );
}
