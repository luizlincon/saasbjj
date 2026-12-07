import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState, type FormEvent } from "react";
import { ExternalLink, ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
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
import { money } from "@/lib/format";
import { prepararMidia } from "@/lib/imagem-upload";
import { CATEGORIAS_SUGERIDAS, MAX_IMAGENS_POR_PRODUTO, STATUS_PEDIDO } from "@/lib/loja";
import { normalizarTelefone } from "@/lib/whatsapp";
import { cn } from "@/lib/utils";
import {
  lojaAdicionarImagemFn,
  lojaAdminPedidosFn,
  lojaAdminProdutosFn,
  lojaExcluirProdutoFn,
  lojaFaturamentoFn,
  lojaDefinirOfertasFn,
  lojaMarcarEntregueFn,
  lojaOfertasFn,
  lojaReenviarYouDrawFn,
  lojaRemoverImagemFn,
  lojaSalvarProdutoFn,
  lojaYouDrawVariantesFn,
} from "@/services/loja.functions";
import { STATUS_YOUDRAW } from "@/lib/youdraw";

/** Texto pronto para o WhatsApp do cliente: rastreio com a marca da Progressive (a YouDraw não aparece). */
const mensagemRastreio = (nome: string, codigo: string, r: { codigo: string; url: string | null }) =>
  `Olá, ${nome.split(" ")[0]}! Seu pedido ${codigo} da +Progressive Shop foi enviado. Código de rastreio: ${r.codigo}${r.url ? `\nAcompanhe: ${r.url}` : ""}`;

export const Route = createFileRoute("/_authenticated/_admin/loja-admin")({
  head: () => ({
    meta: [
      { title: "+Progressive Shop — Administração" },
      { name: "description", content: "Produtos e pedidos da loja." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: LojaAdminPage,
});

type Produto = Awaited<ReturnType<typeof lojaAdminProdutosFn>>[number];
const TOM: Record<string, Tone> = { aguardando_pagamento: "warning", pago: "success", entregue: "muted", cancelado: "muted" };
const lista = (s: string) => [...new Set(s.split(/[,;]/).map((t) => t.trim()).filter(Boolean))];

function LojaAdminPage() {
  const [aba, setAba] = useState<"produtos" | "pedidos" | "faturamento">("produtos");
  return (
    <AppShell>
      <PageHeader
        title="+Progressive Shop"
        description="Produtos e pedidos da loja pública. O cliente paga por PIX; peças da YouDraw vão para a casa dele, as demais são retiradas na academia."
        action={
          <Button asChild variant="outline">
            <Link to="/loja" target="_blank"><ExternalLink className="mr-2 h-4 w-4" /> Ver a loja</Link>
          </Button>
        }
      />
      <div className="mb-6 flex gap-2" role="tablist">
        {(["produtos", "pedidos", "faturamento"] as const).map((a) => (
          <button key={a} role="tab" aria-selected={aba === a} onClick={() => setAba(a)} className={cn("min-h-[40px] rounded-full border px-5 text-sm capitalize transition-colors", aba === a ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted/60")}>
            {a}
          </button>
        ))}
      </div>
      {aba === "produtos" ? <Produtos /> : aba === "pedidos" ? <Pedidos /> : <Faturamento />}
    </AppShell>
  );
}

// ------------------------------------------------------------------ produtos

/** Chave geral das ofertas: desligar faz TODA a loja voltar ao valor original (e é o que o cliente passa a pagar). */
function ChaveDasOfertas() {
  const qc = useQueryClient();
  const ler = useServerFn(lojaOfertasFn);
  const definir = useServerFn(lojaDefinirOfertasFn);
  const { data, isLoading } = useQuery({ queryKey: ["loja-ofertas"], queryFn: () => ler() });
  const [pendente, setPendente] = useState<boolean | null>(null);
  const [salvando, setSalvando] = useState(false);
  const ligadas = data?.ligadas ?? true;

  const confirmar = async () => {
    if (pendente === null) return;
    setSalvando(true);
    try {
      await definir({ data: { ligadas: pendente } });
      await qc.invalidateQueries({ queryKey: ["loja-ofertas"] });
      void qc.invalidateQueries({ queryKey: ["loja-admin-produtos"] });
      toast.success(pendente ? "Ofertas ligadas: a loja voltou aos preços promocionais." : "Ofertas desligadas: a loja agora cobra o valor original.");
      setPendente(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui mudar as ofertas.");
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="mb-4 rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-medium">Ofertas da loja</p>
          <p className="text-sm text-muted-foreground">
            {isLoading ? "Carregando…" : ligadas ? "Ligadas: o cliente paga o preço promocional e vê o valor original riscado." : "Desligadas: todos os produtos com oferta custam o valor original, sem risco."}
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={ligadas} disabled={isLoading || salvando || pendente !== null} onCheckedChange={(v) => setPendente(v)} aria-label="Ofertas da loja" />
          {ligadas ? "Ligadas" : "Desligadas"}
        </label>
      </div>
      {pendente !== null && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3 text-sm">
          <span>{pendente ? "Ligar as ofertas? Os produtos voltam ao preço promocional agora." : "Desligar as ofertas? Todos os produtos passam a custar o valor original agora, e é esse o valor cobrado."}</span>
          <Button type="button" size="sm" disabled={salvando} onClick={() => void confirmar()}>{salvando ? "Salvando…" : "Confirmar"}</Button>
          <Button type="button" size="sm" variant="outline" disabled={salvando} onClick={() => setPendente(null)}>Voltar</Button>
        </div>
      )}
    </div>
  );
}

function Produtos() {
  const qc = useQueryClient();
  const listar = useServerFn(lojaAdminProdutosFn);
  const salvar = useServerFn(lojaSalvarProdutoFn);
  const { data, isLoading } = useQuery({ queryKey: ["loja-admin-produtos"], queryFn: () => listar() });
  const [editando, setEditando] = useState<Produto | "novo" | null>(null);
  const atualizar = () => void qc.invalidateQueries({ queryKey: ["loja-admin-produtos"] });

  const alternar = async (p: Produto, campo: "ativo" | "esgotado") => {
    try {
      await salvar({ data: { id: p.id, nome: p.nome, categoria: p.categoria, descricao: p.descricao, preco: p.preco, tamanhos: p.tamanhos, tamanhosEsgotados: p.tamanhosEsgotados, esgotado: campo === "esgotado" ? !p.esgotado : p.esgotado, ativo: campo === "ativo" ? !p.ativo : p.ativo, ordem: p.ordem, youdrawSkus: p.youdrawSkus } });
      atualizar();
    } catch {
      toast.error("Não consegui alterar.");
    }
  };

  return (
    <>
      <ChaveDasOfertas />
      <div className="mb-4 flex justify-end">
        <Button onClick={() => setEditando("novo")}><Plus className="mr-2 h-4 w-4" /> Novo produto</Button>
      </div>
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !data?.length ? (
        <EmptyState title="Nenhum produto na loja" description="Cadastre o primeiro produto, com fotos e tamanhos, e ele aparece na loja na hora." />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {data.map((p) => (
            <li key={p.id} className={cn("flex gap-4 rounded-xl border border-border bg-card p-4", !p.ativo && "opacity-60")}>
              <div className="h-24 w-20 shrink-0 overflow-hidden rounded bg-muted">
                {p.imagens[0] && <img src={`/api/public/loja-imagem/${p.imagens[0]}`} alt="" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.nome}</p>
                <p className="text-sm text-muted-foreground">{p.modelo ? `${p.modelo} · ` : ""}{p.cor ? `${p.cor} · ` : ""}{p.categoria} · {p.precoOriginal != null && p.precoOriginal > p.preco ? <><s>{money(p.precoOriginal)}</s>{" "}</> : null}{money(p.preco)}{p.tamanhos.length ? ` · ${p.tamanhos.join(" ")}` : ""}{Object.keys(p.youdrawSkus).length ? " · entrega em casa" : ""}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                  <label className="flex items-center gap-2"><Switch checked={p.ativo} onCheckedChange={() => void alternar(p, "ativo")} aria-label={`Mostrar ${p.nome} na loja`} /> Na loja</label>
                  <label className="flex items-center gap-2"><Switch checked={p.esgotado} onCheckedChange={() => void alternar(p, "esgotado")} aria-label={`Marcar ${p.nome} como esgotado`} /> Esgotado</label>
                  <Button size="sm" variant="outline" onClick={() => setEditando(p)}><Pencil className="mr-1.5 h-3.5 w-3.5" /> Editar</Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editando && <FormularioProduto produto={editando === "novo" ? null : editando} estampasExistentes={[...new Set((data ?? []).flatMap((x) => (x.estampa ? [x.estampa] : [])))]} onClose={() => setEditando(null)} onChanged={atualizar} />}
    </>
  );
}

function FormularioProduto({ produto, estampasExistentes, onClose, onChanged }: { produto: Produto | null; estampasExistentes: string[]; onClose: () => void; onChanged: () => void }) {
  const salvarFn = useServerFn(lojaSalvarProdutoFn);
  const excluirFn = useServerFn(lojaExcluirProdutoFn);
  const addImgFn = useServerFn(lojaAdicionarImagemFn);
  const rmImgFn = useServerFn(lojaRemoverImagemFn);
  const arquivo = useRef<HTMLInputElement>(null);

  const [id, setId] = useState(produto?.id ?? null);
  const [imagens, setImagens] = useState<string[]>(produto?.imagens ?? []);
  const [f, setF] = useState({
    nome: produto?.nome ?? "",
    categoria: produto?.categoria ?? "Camisetas",
    preco: produto ? String(produto.preco).replace(".", ",") : "",
    precoOriginal: produto?.precoOriginal != null ? String(produto.precoOriginal).replace(".", ",") : "",
    tamanhos: produto?.tamanhos.join(", ") ?? "",
    esgotados: produto?.tamanhosEsgotados.join(", ") ?? "",
    descricao: produto?.descricao ?? "",
    ordem: String(produto?.ordem ?? 0),
    ativo: produto?.ativo ?? true,
    esgotado: produto?.esgotado ?? false,
    estampa: produto?.estampa ?? "",
    cor: produto?.cor ?? "",
    corHex: produto?.corHex ?? "",
    modelo: produto?.modelo ?? "",
  });
  const [ocupado, setOcupado] = useState(false);
  const [entregaEmCasa, setEntregaEmCasa] = useState(Object.keys(produto?.youdrawSkus ?? {}).length > 0);
  const [skus, setSkus] = useState<Record<string, string>>(produto?.youdrawSkus ?? {});
  const variantesFn = useServerFn(lojaYouDrawVariantesFn);
  const variantes = useQuery({ queryKey: ["loja-youdraw-variantes"], queryFn: () => variantesFn(), enabled: entregaEmCasa, staleTime: 10 * 60_000 });
  const tamanhosAtuais = lista(f.tamanhos);
  const chavesSku = tamanhosAtuais.length ? tamanhosAtuais : [""];

  const gravar = async (): Promise<string | null> => {
    const preco = Number(f.preco.replace(/\./g, "").replace(",", "."));
    if (f.nome.trim().length < 2) return void toast.error("Informe o nome."), null;
    if (!(preco >= 5)) return void toast.error("Informe um preço válido (mínimo R$ 5,00)."), null;
    const original = f.precoOriginal.trim() ? Number(f.precoOriginal.replace(/\./g, "").replace(",", ".")) : null;
    if (original !== null && !(original > preco)) return void toast.error("O preço original (riscado) precisa ser maior que o preço de venda."), null;
    const youdrawSkus = entregaEmCasa ? Object.fromEntries(chavesSku.flatMap((t) => (skus[t]?.trim() ? [[t, skus[t]!.trim()]] : []))) : {};
    if (entregaEmCasa && Object.keys(youdrawSkus).length < chavesSku.length) return void toast.error("Ligue cada tamanho a um SKU da YouDraw (ou desligue a entrega em casa)."), null;
    const corHex = f.corHex.trim();
    if (corHex && !/^#[0-9a-fA-F]{6}$/.test(corHex)) return void toast.error("A cor da bolinha precisa ser no formato #000000."), null;
    const r = await salvarFn({ data: { ...(id ? { id } : {}), nome: f.nome, categoria: f.categoria.trim() || "Outros", descricao: f.descricao || null, preco, ...(original !== null || produto?.precoOriginal != null ? { precoOriginal: original } : {}), tamanhos: tamanhosAtuais, tamanhosEsgotados: lista(f.esgotados), esgotado: f.esgotado, ativo: f.ativo, ordem: Math.trunc(Number(f.ordem) || 0), youdrawSkus, estampa: f.estampa.trim() || null, cor: f.cor.trim() || null, corHex: corHex || null, modelo: f.modelo.trim() || null } });
    setId(r.id);
    onChanged();
    return r.id;
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setOcupado(true);
    try {
      if (await gravar()) {
        toast.success("Produto salvo.");
        onClose();
      }
    } catch (err) {
      toast.error((err as Error).message || "Não consegui salvar.");
    } finally {
      setOcupado(false);
    }
  };

  const adicionarFotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setOcupado(true);
    try {
      // A foto precisa de um produto gravado: grava primeiro se ainda for novo.
      const pid = id ?? (await gravar());
      if (!pid) return;
      for (const file of Array.from(files)) {
        if (imagens.length >= MAX_IMAGENS_POR_PRODUTO) return void toast.error(`No máximo ${MAX_IMAGENS_POR_PRODUTO} fotos.`);
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
          toast.error(`${file.name}: use JPG, PNG ou WebP.`);
          continue;
        }
        const pronta = await prepararMidia(file, "padrao");
        const r = await addImgFn({ data: { produtoId: pid, dados: pronta.imagem } });
        setImagens((atual) => [...atual, r.id]);
        onChanged();
      }
    } catch (err) {
      toast.error((err as Error).message || "Não consegui enviar a foto.");
    } finally {
      setOcupado(false);
      if (arquivo.current) arquivo.current.value = "";
    }
  };

  const removerFoto = async (imgId: string) => {
    try {
      await rmImgFn({ data: { id: imgId } });
      setImagens((a) => a.filter((x) => x !== imgId));
      onChanged();
    } catch {
      toast.error("Não consegui remover a foto.");
    }
  };

  const excluir = async () => {
    if (!id || !window.confirm("Apagar este produto da loja? Os pedidos antigos continuam guardados.")) return;
    try {
      await excluirFn({ data: { id } });
      onChanged();
      onClose();
    } catch {
      toast.error("Não consegui apagar.");
    }
  };

  const campo = (k: keyof typeof f) => ({ value: f[k] as string, onChange: (e: { target: { value: string } }) => setF((a) => ({ ...a, [k]: e.target.value })) });

  return (
    <Dialog open onOpenChange={(a) => !a && !ocupado && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{produto ? "Editar produto" : "Novo produto"}</DialogTitle>
          <DialogDescription>Aparece na loja assim que estiver ativo. Preço e estoque valem no momento da compra.</DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <div>
            <Label htmlFor="lp-nome">Nome</Label>
            <Input id="lp-nome" placeholder="Camiseta Progressive Preta" {...campo("nome")} required />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="lp-preco">Preço (R$)</Label>
              <Input id="lp-preco" inputMode="decimal" placeholder="89,90" {...campo("preco")} required />
              <Label htmlFor="lp-preco-original" className="mt-3 block">Preço original (riscado, opcional)</Label>
              <Input id="lp-preco-original" inputMode="decimal" placeholder="Em branco = sem oferta" {...campo("precoOriginal")} />
              <p className="mt-1 text-xs text-muted-foreground">Oferta: o cliente vê este valor riscado e paga o preço acima.</p>
            </div>
            <div>
              <Label htmlFor="lp-cat">Categoria</Label>
              <Input id="lp-cat" list="lp-cats" {...campo("categoria")} required />
              <datalist id="lp-cats">{CATEGORIAS_SUGERIDAS.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="lp-tam">Tamanhos (separe por vírgula)</Label>
              <Input id="lp-tam" placeholder="P, M, G, GG" {...campo("tamanhos")} />
              <p className="mt-1 text-xs text-muted-foreground">Deixe vazio se o produto não tem tamanho.</p>
            </div>
            <div>
              <Label htmlFor="lp-esg">Tamanhos esgotados</Label>
              <Input id="lp-esg" placeholder="GG" {...campo("esgotados")} />
            </div>
          </div>
          <div className="rounded-lg border border-border p-4">
            <p className="text-sm font-medium">Estampa e cor</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Produtos com a mesma estampa aparecem uma vez só na loja, e o cliente escolhe a cor na página do produto. Cada cor continua sendo um produto (preço, tamanhos, fotos e SKUs próprios).
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]">
              <div>
                <Label htmlFor="lp-estampa">Estampa (nome na vitrine)</Label>
                <Input id="lp-estampa" list="lp-estampas" placeholder="Progressive. Arte Suave - Camiseta Streetwear 30.1" {...campo("estampa")} />
                <datalist id="lp-estampas">{estampasExistentes.map((e) => <option key={e} value={e} />)}</datalist>
              </div>
              <div>
                <Label htmlFor="lp-modelo">Modelo (opcional)</Label>
                <Input id="lp-modelo" placeholder="Camiseta Oversized" {...campo("modelo")} />
              </div>
              <div>
                <Label htmlFor="lp-cor">Cor</Label>
                <Input id="lp-cor" placeholder="Preto" {...campo("cor")} />
              </div>
              <div>
                <Label htmlFor="lp-corhex">Bolinha</Label>
                <div className="flex items-center gap-2">
                  <input id="lp-corhex" type="color" aria-label="Cor da bolinha" value={/^#[0-9a-fA-F]{6}$/.test(f.corHex) ? f.corHex : "#000000"} onChange={(e) => setF((a) => ({ ...a, corHex: e.target.value }))} className="h-10 w-12 cursor-pointer rounded border border-border bg-transparent" />
                  <Input aria-label="Código da cor" className="w-24" placeholder="#000000" {...campo("corHex")} />
                </div>
              </div>
            </div>
          </div>
          <div>
            <Label htmlFor="lp-desc">Descrição</Label>
            <Textarea id="lp-desc" rows={4} {...campo("descricao")} />
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
            <div>
              <Label htmlFor="lp-ordem">Posição na loja (menor aparece primeiro)</Label>
              <Input id="lp-ordem" inputMode="numeric" {...campo("ordem")} />
            </div>
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.ativo} onCheckedChange={(v) => setF((a) => ({ ...a, ativo: v }))} /> Na loja</label>
            <label className="flex items-center gap-2 text-sm"><Switch checked={f.esgotado} onCheckedChange={(v) => setF((a) => ({ ...a, esgotado: v }))} /> Esgotado</label>
          </div>

          <div className="rounded-lg border border-border p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Switch checked={entregaEmCasa} onCheckedChange={setEntregaEmCasa} /> Entrega em casa (produzido pela YouDraw)
            </label>
            <p className="mt-1 text-xs text-muted-foreground">
              Ligado: o cliente informa o endereço e paga o frete; depois do PIX, o pedido vai sozinho para a YouDraw produzir e entregar. O cliente não vê a YouDraw. Desligado: retirada na academia.
            </p>
            {entregaEmCasa && (
              <div className="mt-3 space-y-2">
                {variantes.data && !variantes.data.configurado && <p className="text-sm text-destructive">A chave da YouDraw (YOUDRAW_API_KEY) não está configurada no servidor.</p>}
                {variantes.isError && <p className="text-sm text-destructive">Não consegui listar os produtos da YouDraw. Dá para colar o SKU à mão.</p>}
                {chavesSku.map((t) => (
                  <div key={t || "unico"} className="grid grid-cols-[4rem_1fr] items-center gap-2">
                    <Label htmlFor={`lp-sku-${t}`} className="text-sm">{t || "Único"}</Label>
                    <Input id={`lp-sku-${t}`} list="lp-skus" placeholder={variantes.isLoading ? "Carregando SKUs…" : "SKU da YouDraw"} value={skus[t] ?? ""} onChange={(e) => setSkus((s) => ({ ...s, [t]: e.target.value }))} />
                  </div>
                ))}
                <datalist id="lp-skus">
                  {(variantes.data?.produtos ?? []).flatMap((p) =>
                    p.variantes.map((v) => <option key={v.sku} value={v.sku}>{`${p.nome} · ${v.cor ?? ""} ${v.tamanho ?? ""}${v.custo != null ? ` · custo ${money(v.custo)}` : ""}`}</option>),
                  )}
                </datalist>
                <p className="text-xs text-muted-foreground">Cada produto da loja é uma cor: escolha, para cada tamanho, a variante (cor + tamanho) da YouDraw. O preço da loja precisa cobrir o custo da YouDraw.</p>
              </div>
            )}
          </div>

          <div>
            <Label>Fotos ({imagens.length}/{MAX_IMAGENS_POR_PRODUTO}) · a primeira é a capa</Label>
            <div className="mt-2 flex flex-wrap gap-3">
              {imagens.map((i, n) => (
                <div key={i} className="relative h-24 w-20 overflow-hidden rounded bg-muted">
                  <img src={`/api/public/loja-imagem/${i}`} alt={`Foto ${n + 1}`} className="h-full w-full object-cover" />
                  <button type="button" onClick={() => void removerFoto(i)} aria-label={`Remover foto ${n + 1}`} className="absolute right-1 top-1 rounded bg-background/90 p-1 hover:bg-background"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              {imagens.length < MAX_IMAGENS_POR_PRODUTO && (
                <button type="button" disabled={ocupado} onClick={() => arquivo.current?.click()} className="flex h-24 w-20 flex-col items-center justify-center gap-1 rounded border border-dashed border-border text-xs text-muted-foreground hover:bg-muted/50 disabled:opacity-50">
                  <ImagePlus className="h-5 w-5" /> Adicionar
                </button>
              )}
              <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => void adicionarFotos(e.target.files)} />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">Fotos em pé (4:5) ficam melhor. Adicionar uma foto já grava o produto.</p>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            {id ? <Button type="button" variant="ghost" className="text-destructive" onClick={() => void excluir()} disabled={ocupado}>Apagar produto</Button> : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={ocupado}>Fechar</Button>
              <Button type="submit" disabled={ocupado}>Salvar</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ------------------------------------------------------------------ pedidos

function Pedidos() {
  const qc = useQueryClient();
  const listar = useServerFn(lojaAdminPedidosFn);
  const entregar = useServerFn(lojaMarcarEntregueFn);
  const { data, isLoading } = useQuery({ queryKey: ["loja-admin-pedidos"], queryFn: () => listar(), refetchInterval: 30_000 });
  const [filtro, setFiltro] = useState<"abertos" | "todos">("abertos");

  const marcar = async (id: string) => {
    try {
      await entregar({ data: { id } });
      void qc.invalidateQueries({ queryKey: ["loja-admin-pedidos"] });
    } catch {
      toast.error("Não consegui marcar como entregue.");
    }
  };

  const reenviarFn = useServerFn(lojaReenviarYouDrawFn);
  const reenviar = async (id: string) => {
    try {
      const r = await reenviarFn({ data: { id } });
      if (r.ok) toast.success("Pedido enviado para a YouDraw.");
      else toast.error(r.motivo);
    } catch {
      toast.error("Não consegui falar com a YouDraw.");
    } finally {
      void qc.invalidateQueries({ queryKey: ["loja-admin-pedidos"] });
    }
  };

  const linhas = (data ?? []).filter((p) => filtro === "todos" || p.status === "pago" || p.status === "aguardando_pagamento");
  const paraRetirar = (data ?? []).filter((p) => p.status === "pago").length;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["abertos", "todos"] as const).map((x) => (
          <button key={x} onClick={() => setFiltro(x)} className={cn("min-h-[36px] rounded-md px-3 text-sm capitalize", filtro === x ? "bg-muted font-medium" : "text-muted-foreground hover:bg-muted/50")}>{x === "abertos" ? "Em aberto" : "Todos"}</button>
        ))}
        {paraRetirar > 0 && <span className="text-sm text-muted-foreground">· {paraRetirar} pago(s) esperando retirada</span>}
      </div>
      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : linhas.length === 0 ? (
        <EmptyState title="Nenhum pedido" description="Quando alguém comprar na loja, o pedido aparece aqui." />
      ) : (
        <ul className="space-y-3">
          {linhas.map((p) => {
            const tel = normalizarTelefone(p.telefone);
            return (
              <li key={p.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm">#{p.codigo}</span>
                    <span className="font-medium">{p.nome}</span>
                    <StatusPill tone={TOM[p.status] ?? "muted"}>{STATUS_PEDIDO[p.status] ?? p.status}</StatusPill>
                  </div>
                  <span className="font-display text-lg">{money(p.total)}</span>
                </div>
                <ul className="mt-2 text-sm text-muted-foreground">
                  {p.itens.map((i, n) => <li key={n}>{i.quantidade}× {i.nome}{i.tamanho ? ` (${i.tamanho})` : ""} — {money(i.preco)}</li>)}
                  {p.entrega === "domicilio" && <li>Frete — {money(p.frete)}</li>}
                </ul>
                {p.entrega === "domicilio" && (
                  <div className="mt-3 rounded-lg bg-muted/40 p-3 text-sm">
                    <p className="font-medium">Entrega em casa{p.endereco ? ` · ${p.endereco.cidade}/${p.endereco.uf}` : ""}</p>
                    {p.endereco && (
                      <p className="text-muted-foreground">
                        {p.endereco.rua}, {p.endereco.numero}{p.endereco.complemento ? ` (${p.endereco.complemento})` : ""} · {p.endereco.bairro} · CEP {p.endereco.cep.replace(/^(\d{5})/, "$1-")}
                      </p>
                    )}
                    {p.status !== "aguardando_pagamento" && p.status !== "cancelado" && (
                      <p className="mt-1">
                        {p.youdraw.enviado ? (
                          <>
                            YouDraw {p.youdraw.codigo ? <span className="font-mono">{p.youdraw.codigo}</span> : null} · {STATUS_YOUDRAW[p.youdraw.status ?? "other"] ?? p.youdraw.status}
                            {p.youdraw.custo != null && <span className="text-muted-foreground"> · custo {money(p.youdraw.custo)}</span>}
                          </>
                        ) : (
                          <span className="text-destructive">Ainda não foi para a YouDraw{p.youdraw.erro ? `: ${p.youdraw.erro}` : ""}</span>
                        )}
                      </p>
                    )}
                    {p.youdraw.status === "pending_payment" && (
                      <p className="mt-1 text-xs text-muted-foreground">Pague este pedido no painel da YouDraw (Pedidos) para ele entrar em produção.</p>
                    )}
                    {p.rastreio && (
                      <p className="mt-1">
                        Rastreio: {p.rastreio.url ? <a className="font-mono underline" href={p.rastreio.url} target="_blank" rel="noreferrer">{p.rastreio.codigo}</a> : <span className="font-mono">{p.rastreio.codigo}</span>}
                        {p.rastreio.transportadora ? ` · ${p.rastreio.transportadora}` : ""}
                      </p>
                    )}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">{p.telefone} · {new Date(p.criadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
                  <span className="flex-1" />
                  {tel && (
                    <Button asChild size="sm" variant="outline">
                      <a href={`https://wa.me/${tel}${p.rastreio ? `?text=${encodeURIComponent(mensagemRastreio(p.nome, p.codigo, p.rastreio))}` : ""}`} target="_blank" rel="noreferrer">
                        {p.rastreio ? "Enviar rastreio" : "WhatsApp"}
                      </a>
                    </Button>
                  )}
                  {p.entrega === "domicilio" && p.status === "pago" && !p.youdraw.enviado && (
                    <Button size="sm" variant="outline" onClick={() => void reenviar(p.id)}>Enviar para a YouDraw</Button>
                  )}
                  {p.status === "pago" && <Button size="sm" onClick={() => void marcar(p.id)}>Marcar como entregue</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

// ------------------------------------------------------------------ faturamento (saldo da loja, separado da academia)

function Faturamento() {
  const buscar = useServerFn(lojaFaturamentoFn);
  const { data: r, isLoading } = useQuery({ queryKey: ["loja-admin-faturamento"], queryFn: () => buscar(), refetchInterval: 60_000 });
  if (isLoading || !r) return <Skeleton className="h-48 w-full" />;

  const maior = Math.max(1, ...r.porMes.map((m) => m.total));
  const nomeMes = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "");
  const cartoes = [
    { rotulo: "Hoje", f: r.hoje },
    { rotulo: "Este mês", f: r.mesAtual },
    { rotulo: "Mês passado", f: r.mesAnterior },
    { rotulo: "Desde o início", f: r.geral },
  ];

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Só o que a loja recebeu. Não entra no financeiro da academia, e mensalidades não entram aqui. Valores brutos: as taxas do Asaas aparecem no extrato do Asaas.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cartoes.map((c) => (
          <div key={c.rotulo} className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">{c.rotulo}</p>
            <p className="mt-2 font-display text-2xl">{money(c.f.total)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{c.f.pedidos} {c.f.pedidos === 1 ? "pedido" : "pedidos"}{c.f.pedidos > 0 ? ` · ticket ${money(c.f.ticketMedio)}` : ""}</p>
          </div>
        ))}
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <p className="mb-4 text-xs uppercase tracking-wider text-muted-foreground">Últimos 6 meses</p>
        <div className="flex h-40 items-end gap-3" role="img" aria-label={`Faturamento da loja por mês: ${r.porMes.map((m) => `${nomeMes(m.mes)} ${money(m.total)}`).join(", ")}`}>
          {r.porMes.map((m) => (
            <div key={m.mes} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
              <span className="text-[11px] text-muted-foreground">{m.total > 0 ? money(m.total) : ""}</span>
              <div className="w-full rounded-t bg-primary/80" style={{ height: `${Math.max(m.total > 0 ? 4 : 1, (m.total / maior) * 100)}%` }} />
              <span className="text-xs capitalize">{nomeMes(m.mes)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">PIX gerado, ainda não pago</p>
          <p className="mt-2 font-display text-xl">{money(r.aguardando.total)}</p>
          <p className="mt-1 text-xs text-muted-foreground">{r.aguardando.pedidos} pedido(s). Ainda não é dinheiro recebido.</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs uppercase tracking-wider text-muted-foreground">Pagos esperando retirada</p>
          <p className="mt-2 font-display text-xl">{r.paraEntregar}</p>
          <p className="mt-1 text-xs text-muted-foreground">Marque como entregue na aba Pedidos.</p>
        </div>
      </div>
    </div>
  );
}
