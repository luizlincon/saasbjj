import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { Copy, Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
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
      { title: "Compra coletiva — FlowFight Academy" },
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

interface LinhaDoCarrinho {
  modelo: string | null;
  tamanho: string | null;
  quantidade: number;
}

const MAX_PECAS = 30;

function CartaoDaLista({ lista, alunos }: { lista: Dados["listas"][number]; alunos: Dados["alunos"] }) {
  const qc = useQueryClient();
  const entrar = useServerFn(entrarNaListaFn);
  const [alunoId, setAlunoId] = useState(alunos[0]?.id ?? "");
  const [tamanho, setTamanho] = useState("");
  const [modelo, setModelo] = useState("");
  const [quantidade, setQuantidade] = useState(1);
  const [carrinho, setCarrinho] = useState<LinhaDoCarrinho[]>([]);
  const temModelos = lista.modelos.length > 0;
  const precoDe = (m: string | null) => (m ? (lista.modelos.find((x) => x.nome === m)?.preco ?? lista.preco) : lista.preco);
  const precoMostrado = lista.modelos.find((m) => m.nome === modelo)?.preco ?? lista.preco;
  const [pix, setPix] = useState<Pix | null>(null);
  useEffect(() => {
    if (!alunoId && alunos[0]) setAlunoId(alunos[0].id);
  }, [alunos, alunoId]);

  const pagos = lista.meusPedidos.filter((p) => p.status === "pago");
  const aguardando = lista.meusPedidos.find((p) => p.studentId === alunoId && p.status === "aguardando_pagamento");
  const progresso = Math.min(100, Math.round((lista.pagos / lista.minimo) * 100));
  const pecasNoCarrinho = carrinho.reduce((s, l) => s + l.quantidade, 0);
  const totalDoCarrinho = carrinho.reduce((s, l) => s + precoDe(l.modelo) * l.quantidade, 0);

  const comprar = useMutation({
    mutationFn: () => entrar({ data: { listaId: lista.id, studentId: alunoId, itens: carrinho.map((l) => ({ modelo: l.modelo, tamanho: l.tamanho, quantidade: l.quantidade })) } }),
    onSuccess: (r) => {
      setPix({ paymentId: r.paymentId, valor: r.valor, pixQrCode: r.pixQrCode, pixCopyPaste: r.pixCopyPaste, invoiceUrl: r.invoiceUrl });
      void qc.invalidateQueries({ queryKey: ["compra-coletiva"] });
    },
    onError: (e: Error) => toast.error(e.message || "Não foi possível gerar o PIX."),
  });

  // Quando um PIX é pago (mais um pedido pago), a lista recarrega sozinha: o PIX e o carrinho saem e o cartão mostra as peças.
  const totalPagos = pagos.length;
  useEffect(() => {
    setPix(null);
    setCarrinho([]);
  }, [totalPagos]);

  function adicionar() {
    const erro = temModelos && !modelo ? "Escolha o modelo." : lista.tamanhos.length > 0 && !tamanho ? "Escolha o tamanho." : pecasNoCarrinho + quantidade > MAX_PECAS ? `No máximo ${MAX_PECAS} peças por pedido.` : null;
    if (erro) {
      toast.error(erro);
      return;
    }
    const nova: LinhaDoCarrinho = { modelo: temModelos ? modelo : null, tamanho: lista.tamanhos.length > 0 ? tamanho : null, quantidade };
    setCarrinho((atual) => {
      const i = atual.findIndex((l) => l.modelo === nova.modelo && l.tamanho === nova.tamanho);
      return i >= 0 ? atual.map((l, j) => (j === i ? { ...l, quantidade: l.quantidade + nova.quantidade } : l)) : [...atual, nova];
    });
    setPix(null);
    setQuantidade(1);
  }

  const rotuloDaLinha = (l: LinhaDoCarrinho) => [l.modelo, l.tamanho].filter(Boolean).join(" · ") || "Peça única";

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
            <strong>{lista.pagos}</strong> de {lista.minimo} peças pagas
          </span>
          <span className="text-muted-foreground">{lista.atingiuMinimo ? "Mínimo atingido" : `faltam ${lista.faltam}`}</span>
        </div>
        <div className="mt-1 h-2 w-full bg-muted" role="progressbar" aria-valuenow={lista.pagos} aria-valuemin={0} aria-valuemax={lista.minimo}>
          <div className="h-full bg-foreground" style={{ width: `${progresso}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Prazo: {dateBR(lista.dataLimite)}. Vale a ordem do pagamento.</p>
      </div>

      {pagos.length > 0 && (
        <div className="mt-4 border border-emerald-600/50 bg-emerald-600/10 p-3 text-sm">
          <p className="font-medium">Você está na lista (pagamento confirmado):</p>
          <ul className="mt-1 space-y-0.5">
            {pagos.map((p) => (
              <li key={p.pedidoId}>
                {alunos.length > 1 && p.nome ? `${p.nome}: ` : ""}
                {p.rotulo}
                {p.posicao ? ` (posição ${p.posicao})` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}

      {lista.status === "fechada" ? (
        <p className="mt-4 border border-border p-3 text-sm">Lista fechada: o pedido foi feito. A academia avisa quando chegar.</p>
      ) : !lista.aceitaPedidos ? (
        <p className="mt-4 text-sm text-muted-foreground">{lista.motivo}</p>
      ) : pix ? (
        <div className="mt-4 flex flex-col items-center gap-3 border border-border p-4 text-sm">
          <p>
            Pague <strong>{money(pix.valor)}</strong> por PIX. Assim que o pagamento cair, as peças entram na lista (esta tela atualiza sozinha, sem precisar sair).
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
          <button type="button" onClick={() => setPix(null)} className="text-muted-foreground underline underline-offset-4 hover:text-foreground">
            Mudar o carrinho (gerar outro PIX troca este)
          </button>
        </div>
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-medium">{pagos.length > 0 ? "Quer mais peças? (outro tamanho, esposa, filho…)" : "Monte o seu pedido: dá para colocar várias peças, de tamanhos diferentes."}</p>
          {aguardando && <p className="text-sm text-muted-foreground">Você já gerou um PIX ({aguardando.rotulo}) e ele ainda não foi pago. Gerar de novo troca o anterior.</p>}
          {alunos.length > 1 && (
            <label className="block text-sm">
              <span className="font-medium">Em nome de quem?</span>
              <select
                value={alunoId}
                onChange={(e) => {
                  setAlunoId(e.target.value);
                  setCarrinho([]);
                }}
                className="mt-1 h-11 w-full border border-input bg-background px-3"
              >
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
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">Quantidade</span>
            <button type="button" aria-label="Menos uma" disabled={quantidade <= 1} onClick={() => setQuantidade((q) => Math.max(1, q - 1))} className="flex h-11 w-11 items-center justify-center border border-border disabled:opacity-40">
              <Minus className="h-4 w-4" />
            </button>
            <span className="w-8 text-center font-semibold" aria-live="polite">
              {quantidade}
            </span>
            <button type="button" aria-label="Mais uma" disabled={quantidade >= MAX_PECAS} onClick={() => setQuantidade((q) => Math.min(MAX_PECAS, q + 1))} className="flex h-11 w-11 items-center justify-center border border-border disabled:opacity-40">
              <Plus className="h-4 w-4" />
            </button>
          </div>
          <Button type="button" variant="outline" onClick={adicionar} className="min-h-12 w-full rounded-none text-base font-bold">
            <Plus className="mr-2 h-5 w-5" /> Adicionar ao carrinho
          </Button>

          {carrinho.length > 0 && (
            <div className="border border-border p-3 text-sm">
              <p className="font-medium">Seu carrinho</p>
              <ul className="mt-2 divide-y divide-border">
                {carrinho.map((l, i) => (
                  <li key={`${l.modelo}|${l.tamanho}`} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      {l.quantidade}× {rotuloDaLinha(l)}
                    </span>
                    <span className="flex items-center gap-2">
                      {money(precoDe(l.modelo) * l.quantidade)}
                      <button type="button" aria-label={`Remover ${rotuloDaLinha(l)}`} onClick={() => setCarrinho((atual) => atual.filter((_, j) => j !== i))} className="flex h-9 w-9 items-center justify-center border border-border">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex justify-between font-semibold">
                <span>
                  Total ({pecasNoCarrinho} {pecasNoCarrinho === 1 ? "peça" : "peças"})
                </span>
                <span>{money(totalDoCarrinho)}</span>
              </p>
            </div>
          )}
          <Button type="button" disabled={comprar.isPending || !alunoId || carrinho.length === 0} onClick={() => comprar.mutate()} className="min-h-12 w-full rounded-none text-base font-bold">
            <ShoppingBag className="mr-2 h-5 w-5" /> {comprar.isPending ? "Gerando PIX…" : carrinho.length === 0 ? "Adicione peças ao carrinho" : `Gerar PIX de ${money(totalDoCarrinho)}`}
          </Button>
        </div>
      )}
    </article>
  );
}