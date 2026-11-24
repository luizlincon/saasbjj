import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { CartaoAnuncio, CartaoAnuncioSalvo } from "@/components/anuncios/BannerAnuncios";
import { GuiaDoAnuncio } from "@/components/anuncios/GuiaDoAnuncio";
import { SeletorImagem, type ValorMidia } from "@/components/anuncios/SeletorImagem";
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
import {
  LIMITES_ANUNCIO,
  novoAnuncioSchema,
  ROTULO_FORMATO,
  ROTULO_PUBLICO,
  situacaoAnuncio,
  type Anuncio,
  type FormatoAnuncio,
  type PublicoAnuncio,
  type SituacaoAnuncio,
} from "@/lib/anuncios";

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

const COLUNAS = "id, titulo, texto, formato, tem_imagem, tem_imagem_celular, tem_midia, midia_tipo, link_url, rotulo_link, publico, inicio, fim, ativo, ordem";
const formatar = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "sem data");

const SEM_MIDIA: ValorMidia = { imagem: null, midia: null };
const VAZIO = {
  formato: "padrao" as FormatoAnuncio,
  titulo: "",
  texto: "",
  link_url: "",
  rotulo_link: "",
  publico: "todos" as PublicoAnuncio,
  inicio: "",
  fim: "",
  ordem: "0",
};

function AnunciosPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // No celular o formulário abre abaixo da tela e parecia que nada aconteceu: leva até ele e foca o título.
  useEffect(() => {
    if (!aberto) return;
    const f = formRef.current;
    if (!f) return;
    const reduz = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    f.scrollIntoView({ behavior: reduz ? "auto" : "smooth", block: "start" });
    f.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
  }, [aberto]);
  const [f, setF] = useState(VAZIO);
  const [midia, setMidia] = useState<ValorMidia>(SEM_MIDIA);
  const [celular, setCelular] = useState<string | null>(null);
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

  const banner = f.formato === "banner";

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const r = novoAnuncioSchema.safeParse({
      ...f,
      // Só enviou a versão de celular? Ela vale como banner também (antes dava "precisa de uma imagem" com a prévia mostrando a imagem).
      imagem_data: midia.imagem ?? (banner ? celular : null),
      midia_tipo: midia.midia?.tipo ?? null,
      midia_data: midia.midia?.dataUrl ?? null,
      imagem_celular_data: banner ? celular : null,
      // no banner o botão e o texto não existem: a imagem inteira é o anúncio (e o link)
      rotulo_link: banner ? "" : f.rotulo_link,
      texto: banner ? "" : f.texto,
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
    setMidia(SEM_MIDIA);
    setCelular(null);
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
  const set = (k: Exclude<keyof typeof VAZIO, "formato">) => (e: { target: { value: string } }) => setF((v) => ({ ...v, [k]: e.target.value }));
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
        <form ref={formRef} onSubmit={salvar} className="scroll-mt-20 mb-8 grid gap-4 rounded-xl border border-border bg-card p-5 lg:grid-cols-2">
          <fieldset className="space-y-2 lg:col-span-2">
            <legend className="mb-1 text-sm font-medium">Formato do anúncio</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(Object.keys(ROTULO_FORMATO) as FormatoAnuncio[]).map((k) => (
                <label
                  key={k}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition-colors ${f.formato === k ? "border-accent bg-accent/5" : "border-border hover:bg-muted/40"}`}
                >
                  <input type="radio" name="formato" value={k} checked={f.formato === k} onChange={() => setF((v) => ({ ...v, formato: k }))} className="mt-1" />
                  <span>
                    <span className="block font-medium">{ROTULO_FORMATO[k]}</span>
                    <span className="block text-xs text-muted-foreground">
                      {k === "padrao" ? "Imagem pequena, título, texto e botão escritos pelo sistema." : "A imagem ocupa a faixa inteira; nada é escrito por cima. Ideal para arte pronta."}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="titulo">
              {banner ? "Nome do anúncio (só para você reconhecer na lista)" : "Título"}{" "}
              <span className="text-muted-foreground">({f.titulo.length}/{LIMITES_ANUNCIO.titulo})</span>
            </Label>
            <Input id="titulo" value={f.titulo} onChange={set("titulo")} maxLength={LIMITES_ANUNCIO.titulo} placeholder={banner ? "Ex.: Campanha de matrícula de novembro" : "Ex.: Camisa oficial da equipe"} />
          </div>

          {!banner && (
            <div className="space-y-1.5 lg:col-span-2">
              <Label htmlFor="texto">Texto <span className="text-muted-foreground">({f.texto.length}/{LIMITES_ANUNCIO.texto})</span></Label>
              <Textarea id="texto" value={f.texto} onChange={set("texto")} maxLength={LIMITES_ANUNCIO.texto} rows={3} />
            </div>
          )}

          <div className="space-y-1.5 lg:col-span-2">
            <Label>{banner ? "Banner (imagem, GIF ou vídeo)" : "Imagem, GIF ou vídeo (opcional)"}</Label>
            <SeletorImagem valor={midia} onChange={setMidia} uso={banner ? "banner" : "padrao"} />
          </div>

          {banner && (
            <div className="space-y-1.5 lg:col-span-2">
              <Label>Versão para celular (opcional, recomendado)</Label>
              <p className="text-xs text-muted-foreground">
                Uma faixa larga fica com letras minúsculas no celular. Envie uma versão mais alta (ideal 800×400 px) e o celular usa essa; tablet e computador usam o banner largo.
              </p>
              <SeletorImagem valor={{ imagem: celular, midia: null }} onChange={(v) => setCelular(v.imagem)} uso="celular" />
            </div>
          )}

          <div className={`space-y-1.5 ${banner ? "lg:col-span-2" : ""}`}>
            <Label htmlFor="link">{banner ? "Link ao tocar no banner (opcional, começa com https://)" : "Link do botão (opcional, começa com https://)"}</Label>
            <Input id="link" value={f.link_url} onChange={set("link_url")} placeholder="https://wa.me/55..." />
          </div>
          {!banner && (
            <div className="space-y-1.5">
              <Label htmlFor="rotulo">Texto do botão <span className="text-muted-foreground">({f.rotulo_link.length}/{LIMITES_ANUNCIO.rotuloLink})</span></Label>
              <Input id="rotulo" value={f.rotulo_link} onChange={set("rotulo_link")} maxLength={LIMITES_ANUNCIO.rotuloLink} placeholder="Ex.: Quero a minha" />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="publico">Quem vê</Label>
            <select id="publico" value={f.publico} onChange={set("publico")} className="h-10 w-full rounded-md border border-border bg-background px-3 text-base md:text-sm">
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
            <p className="eyebrow mb-2 text-muted-foreground">Prévia (computador)</p>
            <div className="rounded-lg border border-border bg-background px-4 py-3">
              <CartaoAnuncio
                a={previa}
                formato={f.formato}
                imagem={midia.imagem ?? (banner ? celular : null)}
                midia={midia.midia ? { tipo: midia.midia.tipo, url: midia.midia.dataUrl } : null}
                imagemCelular={celular}
              />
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
                    {a.formato === "banner" ? "Banner completo" : "Padrão"} · {ROTULO_PUBLICO[a.publico]} · {formatar(a.inicio)} até {formatar(a.fim)} · ordem {a.ordem}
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
