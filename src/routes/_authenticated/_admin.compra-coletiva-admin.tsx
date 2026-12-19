import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Copy, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { lerModelos, textoDoPedido, textoDosModelos } from "@/lib/compra-coletiva";
import { lerNumeroBR } from "@/lib/desconto-matricula";
import { dateBR, hojeISO, money } from "@/lib/format";
import { cancelarListaFn, definirAtivaFn, fecharListaFn, listasAdminFn, resumoDaListaFn, salvarListaFn } from "@/services/compra-coletiva.functions";

export const Route = createFileRoute("/_authenticated/_admin/compra-coletiva-admin")({
  head: () => ({
    meta: [
      { title: "Compra coletiva (admin) — FlowFight Academy" },
      { name: "description", content: "Listas de compra coletiva: criar, ativar, acompanhar e fechar." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CompraColetivaAdminPage,
});

type Lista = Awaited<ReturnType<typeof listasAdminFn>>[number];

const STATUS: Record<Lista["status"], { rotulo: string; tom: Tone }> = {
  aberta: { rotulo: "Aberta", tom: "success" },
  fechada: { rotulo: "Fechada", tom: "muted" },
  cancelada: { rotulo: "Cancelada", tom: "danger" },
};

const VAZIO = { id: null as string | null, titulo: "", descricao: "", preco: "", modelos: "", tamanhos: "P, M, G, GG", imagemUrl: "", minimo: "10", dataLimite: "" };

function CompraColetivaAdminPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const listar = useServerFn(listasAdminFn);
  const { data, isPending, error } = useQuery({ queryKey: ["compra-coletiva-admin", user?.id], enabled: !!user?.id, queryFn: () => listar(), refetchInterval: 20_000 });
  const [editando, setEditando] = useState<typeof VAZIO | null>(null);
  const [detalhe, setDetalhe] = useState<Lista | null>(null);
  const recarregar = () => void qc.invalidateQueries({ queryKey: ["compra-coletiva-admin"] });

  const ativar = useServerFn(definirAtivaFn);
  const alternar = useMutation({
    mutationFn: (v: { id: string; ativa: boolean }) => ativar({ data: v }),
    onSuccess: recarregar,
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AppShell>
      <PageHeader
        title="Compra coletiva"
        description="Abra uma lista (ex.: rashguard), os alunos pagam por PIX e entram na ordem do pagamento. Bateu o mínimo, você fecha e faz o pedido de uma vez."
        action={
          <Button type="button" onClick={() => setEditando({ ...VAZIO, dataLimite: hojeISO() })} className="rounded-none">
            <Plus className="mr-2 h-4 w-4" /> Nova lista
          </Button>
        }
      />
      {isPending ? (
        <Skeleton className="h-40 w-full" />
      ) : error ? (
        <EmptyState title="Sem acesso ou falha ao carregar" description={error instanceof Error ? error.message : "Tente de novo."} />
      ) : !data?.length ? (
        <EmptyState title="Nenhuma lista criada" description="Crie a primeira com “Nova lista”. Ela nasce desativada: ligue quando quiser abrir para os alunos." />
      ) : (
        <div className="grid gap-4">
          {data.map((l) => (
            <article key={l.id} className="border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-display text-xl">{l.titulo}</h2>
                  <p className="text-sm text-muted-foreground">
                    {l.modelos.length > 0 ? l.modelos.map((m) => `${m.nome} ${money(m.preco)}`).join(" · ") : money(l.preco)} · mínimo {l.minimo} · prazo {dateBR(l.dataLimite)}
                    {l.prazoVencido && l.status === "aberta" ? " (vencido)" : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusPill tone={STATUS[l.status].tom}>{STATUS[l.status].rotulo}</StatusPill>
                  {l.status === "aberta" && (
                    <label className="flex items-center gap-2 text-sm">
                      <Switch checked={l.ativa} disabled={alternar.isPending} onCheckedChange={(v) => alternar.mutate({ id: l.id, ativa: v })} aria-label={`Lista ${l.ativa ? "ativa" : "desativada"}`} />
                      {l.ativa ? "Ativa" : "Desativada"}
                    </label>
                  )}
                </div>
              </div>
              <p className="mt-3 text-sm">
                <strong>{l.pagos}</strong> peças pagas de {l.minimo}
                {l.atingiuMinimo ? " · mínimo atingido" : ` · faltam ${l.faltam}`} · {l.aguardando} aguardando PIX · arrecadado <strong>{money(l.arrecadado)}</strong>
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="rounded-none" onClick={() => setDetalhe(l)}>
                  Ver lista e pedido
                </Button>
                {l.status === "aberta" && (
                  <Button type="button" variant="outline" className="rounded-none" onClick={() => setEditando({ id: l.id, titulo: l.titulo, descricao: l.descricao ?? "", preco: String(l.preco).replace(".", ","), modelos: textoDosModelos(l.modelos), tamanhos: l.tamanhos.join(", "), imagemUrl: l.imagemUrl ?? "", minimo: String(l.minimo), dataLimite: l.dataLimite })}>
                    <Pencil className="mr-2 h-4 w-4" /> Editar / prorrogar
                  </Button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {editando && <FormularioDaLista inicial={editando} aoFechar={() => setEditando(null)} aoSalvar={() => { setEditando(null); recarregar(); }} />}
      {detalhe && <DetalheDaLista lista={detalhe} aoFechar={() => setDetalhe(null)} aoMudar={() => { setDetalhe(null); recarregar(); }} />}
    </AppShell>
  );
}

function FormularioDaLista({ inicial, aoFechar, aoSalvar }: { inicial: typeof VAZIO; aoFechar: () => void; aoSalvar: () => void }) {
  const salvarFn = useServerFn(salvarListaFn);
  const [f, setF] = useState(inicial);
  const salvar = useMutation({
    mutationFn: () => {
      const modelos = lerModelos(f.modelos);
      if (f.modelos.trim() && modelos.length === 0) throw new Error("Não entendi os modelos. Use uma linha por modelo, assim: Manga Longa = 129,90");
      const preco = modelos.length > 0 ? Math.min(...modelos.map((m) => m.preco)) : lerNumeroBR(f.preco);
      return salvarFn({
        data: {
          id: f.id,
          titulo: f.titulo,
          descricao: f.descricao.trim() || null,
          preco,
          modelos,
          tamanhos: f.tamanhos.split(/[,;\n]/).map((t) => t.trim()).filter(Boolean),
          imagemUrl: f.imagemUrl.trim() || null,
          minimo: Number(f.minimo),
          dataLimite: f.dataLimite,
        },
      });
    },
    onSuccess: () => {
      toast.success("Lista salva.");
      aoSalvar();
    },
    onError: (e: Error) => toast.error(e.message || "Confira os campos."),
  });
  const enviar = (e: FormEvent) => {
    e.preventDefault();
    salvar.mutate();
  };
  return (
    <Dialog open onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{f.id ? "Editar lista" : "Nova lista de compra coletiva"}</DialogTitle>
          <DialogDescription>Depois que alguém entrar, preço e tamanhos ficam travados. A data e o mínimo podem mudar a qualquer momento.</DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="grid gap-3">
          <div>
            <Label htmlFor="cc-titulo">Produto</Label>
            <Input id="cc-titulo" value={f.titulo} maxLength={120} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Rashguard FlowFight" required />
          </div>
          <div>
            <Label htmlFor="cc-desc">Descrição (opcional)</Label>
            <Textarea id="cc-desc" value={f.descricao} maxLength={1000} onChange={(e) => setF({ ...f, descricao: e.target.value })} rows={3} />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <Label htmlFor="cc-preco">Preço (R$)</Label>
              <Input id="cc-preco" inputMode="decimal" value={f.preco} onChange={(e) => setF({ ...f, preco: e.target.value })} placeholder="149,90" required={!f.modelos.trim()} disabled={!!f.modelos.trim()} />
            </div>
            <div>
              <Label htmlFor="cc-min">Mínimo de peças pagas</Label>
              <Input id="cc-min" type="number" min={1} max={1000} value={f.minimo} onChange={(e) => setF({ ...f, minimo: e.target.value })} required />
            </div>
            <div>
              <Label htmlFor="cc-data">Data limite</Label>
              <Input id="cc-data" type="date" value={f.dataLimite} onChange={(e) => setF({ ...f, dataLimite: e.target.value })} required />
            </div>
          </div>
          <div>
            <Label htmlFor="cc-modelos">Modelos com preço (opcional, uma linha por modelo)</Label>
            <Textarea id="cc-modelos" value={f.modelos} onChange={(e) => setF({ ...f, modelos: e.target.value })} rows={3} placeholder={"Manga Longa = 129,90\nManga Curta = 119,90"} />
            <p className="mt-1 text-xs text-muted-foreground">Se preencher, o aluno escolhe o modelo e o preço único acima é ignorado.</p>
          </div>
          <div>
            <Label htmlFor="cc-tam">Tamanhos (separados por vírgula; vazio = tamanho único)</Label>
            <Input id="cc-tam" value={f.tamanhos} onChange={(e) => setF({ ...f, tamanhos: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="cc-img">Imagem (opcional, endereço https://…)</Label>
            <Input id="cc-img" value={f.imagemUrl} onChange={(e) => setF({ ...f, imagemUrl: e.target.value })} placeholder="https://…" />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="rounded-none" onClick={aoFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending} className="rounded-none">
              {salvar.isPending ? "Salvando…" : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DetalheDaLista({ lista, aoFechar, aoMudar }: { lista: Lista; aoFechar: () => void; aoMudar: () => void }) {
  const resumoFn = useServerFn(resumoDaListaFn);
  const fecharFn = useServerFn(fecharListaFn);
  const cancelarFn = useServerFn(cancelarListaFn);
  const [confirmar, setConfirmar] = useState<"fechar" | "cancelar" | null>(null);
  const { data, isPending } = useQuery({ queryKey: ["compra-coletiva-resumo", lista.id], queryFn: () => resumoFn({ data: { id: lista.id } }), refetchInterval: 15_000 });

  const fechar = useMutation({
    mutationFn: () => fecharFn({ data: { id: lista.id } }),
    onSuccess: (r) => {
      toast.success(`Lista fechada com ${r.resumo.pagos} pagos.${r.pixDescartados ? ` ${r.pixDescartados} PIX sem pagamento foram descartados.` : ""}`);
      aoMudar();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const cancelar = useMutation({
    mutationFn: () => cancelarFn({ data: { id: lista.id } }),
    onSuccess: (r) => {
      toast.success(r.pagosParaEstornar > 0 ? `Lista cancelada. Estorne ${r.pagosParaEstornar} pagamento(s) no Asaas.` : "Lista cancelada.");
      aoMudar();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Usa a contagem que atualiza sozinha (a do cartão é de quando a janela abriu).
  const pagosAgora = data?.pagos ?? lista.pagos;
  const atingiu = pagosAgora >= lista.minimo;

  const copiar = () => {
    if (!data) return;
    void navigator.clipboard.writeText(textoDoPedido(lista.titulo, data)).then(() => toast.success("Pedido copiado."), () => toast.error("Não consegui copiar."));
  };

  return (
    <Dialog open onOpenChange={(o) => !o && aoFechar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{lista.titulo}</DialogTitle>
          <DialogDescription>
            {lista.pagos} peças pagas de {lista.minimo} · arrecadado {money(lista.arrecadado)}
          </DialogDescription>
        </DialogHeader>
        {isPending || !data ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <div className="space-y-4 text-sm">
            <section>
              <h3 className="font-medium">Pedido ao fornecedor (só quem pagou)</h3>
              {data.porTamanho.length === 0 ? (
                <p className="text-muted-foreground">Ninguém pagou ainda.</p>
              ) : (
                <ul className="mt-1">
                  {data.porTamanho.map((t) => (
                    <li key={t.tamanho}>
                      {t.tamanho}: <strong>{t.quantidade}</strong>
                    </li>
                  ))}
                </ul>
              )}
              {data.pagos > 0 && (
                <Button type="button" variant="outline" size="sm" className="mt-2 rounded-none" onClick={copiar}>
                  <Copy className="mr-2 h-4 w-4" /> Copiar pedido
                </Button>
              )}
            </section>
            <section>
              <h3 className="font-medium">Ordem de pagamento</h3>
              <ol className="mt-1 max-h-60 overflow-y-auto">
                {data.fila.map((p) => (
                  <li key={p.id} className="flex justify-between gap-3 border-b border-border py-1">
                    <span>
                      {p.posicao}. {p.nome}{p.pecas > 1 ? ` (${p.pecas} peças)` : ""}
                    </span>
                    <span className="text-muted-foreground">
                      {p.rotulo} · {money(p.valor)}
                    </span>
                  </li>
                ))}
              </ol>
              {data.aguardando > 0 && <p className="mt-2 text-muted-foreground">{data.aguardando} PIX gerado(s) ainda sem pagamento.</p>}
            </section>
          </div>
        )}
        {lista.status === "aberta" && (
          <DialogFooter className="gap-2 sm:justify-between">
            {confirmar === "cancelar" ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Cancelar a lista? Quem já pagou precisa ser estornado no Asaas.</span>
                <Button type="button" variant="destructive" className="rounded-none" disabled={cancelar.isPending} onClick={() => cancelar.mutate()}>
                  Sim, cancelar
                </Button>
                <Button type="button" variant="outline" className="rounded-none" onClick={() => setConfirmar(null)}>
                  Voltar
                </Button>
              </div>
            ) : confirmar === "fechar" ? (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>Fechar a lista com {pagosAgora} pagos? Os PIX sem pagamento serão descartados.</span>
                <Button type="button" className="rounded-none" disabled={fechar.isPending} onClick={() => fechar.mutate()}>
                  Sim, fechar
                </Button>
                <Button type="button" variant="outline" className="rounded-none" onClick={() => setConfirmar(null)}>
                  Voltar
                </Button>
              </div>
            ) : (
              <>
                <Button type="button" variant="outline" className="rounded-none" onClick={() => setConfirmar("cancelar")}>
                  Cancelar lista
                </Button>
                <Button type="button" className="rounded-none" disabled={!atingiu} title={atingiu ? "" : "Ainda não bateu o mínimo"} onClick={() => setConfirmar("fechar")}>
                  Fechar lista e fazer o pedido
                </Button>
              </>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
