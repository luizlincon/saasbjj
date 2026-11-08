import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { CartaoAnuncio, CartaoAnuncioSalvo } from "@/components/anuncios/BannerAnuncios";
import { SeletorImagem } from "@/components/anuncios/SeletorImagem";
import { GuiaDoAnuncio } from "@/components/anuncios/GuiaDoAnuncio";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { dataHoraLocalParaIso } from "@/lib/recados/datas";
import { LIMITES_ANUNCIO, novoAnuncioSchema, ROTULO_PUBLICO, situacaoAnuncio, type Anuncio, type PublicoAnuncio, type SituacaoAnuncio } from "@/lib/anuncios";

export const Route = createFileRoute("/_authenticated/_admin/anuncios")({
  head: () => ({
    meta: [
      { title: "Anúncios — Progressive BJJ" },
      { name: "description", content: "Anúncios que aparecem no rodapé do sistema para quem está logado." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AnunciosPage,
});

const SITUACAO: Record<SituacaoAnuncio, { texto: string; tom: Tone }> = {
  no_ar: { texto: "No ar", tom: "success" },
  agendado: { texto: "Agendado", tom: "warning" },
  encerrado: { texto: "Encerrado", tom: "muted" },
  pausado: { texto: "Pausado", tom: "muted" },
};

const COLUNAS = "id, titulo, texto, tem_imagem, link_url, rotulo_link, publico, inicio, fim, ativo, ordem";
const formatar = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "sem data");

const VAZIO = { titulo: "", texto: "", imagem_data: null as string | null, link_url: "", rotulo_link: "", publico: "todos" as PublicoAnuncio, inicio: "", fim: "", ordem: "0" };

function AnunciosPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(VAZIO);
  const [salvando, setSalvando] = useState(false);

  const lista = useQuery({
    queryKey: ["anuncios-admin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("anuncios").select(COLUNAS).order("ordem").order("created_at", { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as Anuncio[];
    },
  });

  const recarregar = () => {
    void qc.invalidateQueries({ queryKey: ["anuncios-admin"] });
    void qc.invalidateQueries({ queryKey: ["anuncios-rodape"] });
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const r = novoAnuncioSchema.safeParse({
      ...f,
      inicio: f.inicio ? dataHoraLocalParaIso(f.inicio) : null,
      fim: f.fim ? dataHoraLocalParaIso(f.fim) : null,
      ordem: Number(f.ordem) || 0,
    });
    if (!r.success) return void toast.error(r.error.issues[0]!.message);
    setSalvando(true);
    const { error } = await supabase.from("anuncios").insert({ ...r.data, inicio: r.data.inicio ?? null, fim: r.data.fim ?? null, created_by: user?.id ?? null });
    setSalvando(false);
    if (error) return void toast.error("Não consegui salvar o anúncio.");
    toast.success("Anúncio criado. Já aparece no rodapé para quem está logado.");
    setF(VAZIO);
    setAberto(false);
    recarregar();
  };

  const alternar = async (a: Anuncio, ativo: boolean) => {
    const { error } = await supabase.from("anuncios").update({ ativo }).eq("id", a.id);
    if (error) return void toast.error("Não consegui alterar.");
    recarregar();
  };

  const apagar = async (a: Anuncio) => {
    if (!window.confirm(`Apagar o anúncio "${a.titulo}"? Isto não pode ser desfeito.`)) return;
    const { error } = await supabase.from("anuncios").delete().eq("id", a.id);
    if (error) return void toast.error("Não consegui apagar.");
    recarregar();
  };

  const agora = new Date();
  const set = (k: Exclude<keyof typeof VAZIO, "imagem_data">) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [k]: e.target.value }));
  const previa = { titulo: f.titulo || "Título do anúncio", texto: f.texto || "O texto aparece aqui, em até duas linhas.", link_url: f.link_url || null, rotulo_link: f.rotulo_link || null };

  return (
    <AppShell>
      <PageHeader
        title="Anúncios"
        description="Faixa no rodapé do sistema com informações e propagandas da Progressive. Só quem está logado vê, e cada pessoa vê o que é dirigido ao perfil dela."
        action={
          <Button onClick={() => setAberto((v) => !v)}>
            <Plus className="mr-2 h-4 w-4" />
            Novo anúncio
          </Button>
        }
      />

      <GuiaDoAnuncio />

      {aberto && (
        <form onSubmit={salvar} className="mb-8 grid gap-4 rounded-xl border border-border bg-card p-5 lg:grid-cols-2">
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="titulo">Título <span className="text-muted-foreground">({f.titulo.length}/{LIMITES_ANUNCIO.titulo})</span></Label>
            <Input id="titulo" value={f.titulo} onChange={set("titulo")} maxLength={LIMITES_ANUNCIO.titulo} placeholder="Ex.: Camisa oficial da equipe" />
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="texto">Texto <span className="text-muted-foreground">({f.texto.length}/{LIMITES_ANUNCIO.texto})</span></Label>
            <Textarea id="texto" value={f.texto} onChange={set("texto")} maxLength={LIMITES_ANUNCIO.texto} rows={3} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="link">Link do botão (opcional, começa com https://)</Label>
            <Input id="link" value={f.link_url} onChange={set("link_url")} placeholder="https://wa.me/55..." />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rotulo">Texto do botão <span className="text-muted-foreground">({f.rotulo_link.length}/{LIMITES_ANUNCIO.rotuloLink})</span></Label>
            <Input id="rotulo" value={f.rotulo_link} onChange={set("rotulo_link")} maxLength={LIMITES_ANUNCIO.rotuloLink} placeholder="Ex.: Quero a minha" />
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label>Imagem (opcional)</Label>
            <SeletorImagem valor={f.imagem_data} onChange={(v) => setF((x) => ({ ...x, imagem_data: v }))} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="publico">Quem vê</Label>
            <select id="publico" value={f.publico} onChange={set("publico")} className="h-10 w-full rounded-md border border-border bg-background px-3 text-sm">
              {(Object.keys(ROTULO_PUBLICO) as PublicoAnuncio[]).map((k) => (
                <option key={k} value={k}>{ROTULO_PUBLICO[k]}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ordem">Ordem (menor aparece primeiro)</Label>
            <Input id="ordem" type="number" min={0} max={999} value={f.ordem} onChange={set("ordem")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="inicio">Começa em (opcional)</Label>
            <Input id="inicio" type="datetime-local" value={f.inicio} onChange={set("inicio")} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="fim">Termina em (opcional)</Label>
            <Input id="fim" type="datetime-local" value={f.fim} onChange={set("fim")} />
          </div>

          <div className="lg:col-span-2">
            <p className="eyebrow mb-2 text-muted-foreground">Prévia</p>
            <div className="rounded-lg border border-border bg-background px-4 py-3">
              <CartaoAnuncio a={previa} imagem={f.imagem_data} />
            </div>
          </div>
          <div className="flex gap-3 lg:col-span-2">
            <Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Publicar anúncio"}</Button>
            <Button type="button" variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
          </div>
        </form>
      )}

      {lista.isLoading ? (
        <Skeleton className="h-40" />
      ) : lista.data && lista.data.length > 0 ? (
        <div className="space-y-3">
          {lista.data.map((a) => {
            const s = situacaoAnuncio(a, agora);
            return (
              <div key={a.id} className="rounded-xl border border-border bg-card p-4">
                <div className="mb-3 flex flex-wrap items-center gap-3">
                  <StatusPill tone={SITUACAO[s].tom}>{SITUACAO[s].texto}</StatusPill>
                  <span className="text-xs text-muted-foreground">
                    {ROTULO_PUBLICO[a.publico]} · {formatar(a.inicio)} até {formatar(a.fim)} · ordem {a.ordem}
                  </span>
                  <div className="ml-auto flex items-center gap-3">
                    <label className="flex items-center gap-2 text-xs text-muted-foreground">
                      Ativo
                      <Switch checked={a.ativo} onCheckedChange={(v) => void alternar(a, v)} />
                    </label>
                    <Button size="sm" variant="outline" onClick={() => void apagar(a)} aria-label={`Apagar ${a.titulo}`}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                <CartaoAnuncioSalvo a={a} />
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState title="Nenhum anúncio ainda" description="Crie o primeiro: ele aparece no rodapé do sistema para quem estiver logado, dentro do período escolhido." />
      )}
    </AppShell>
  );
}
