import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Loader2, LocateFixed, Save, Upload } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { RecebimentoDaAcademia } from "@/components/configuracoes/RecebimentoDaAcademia";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { MENSAGEM_SEM_GEOLOCALIZACAO, mensagemErroGeolocalizacao } from "@/lib/frequencia/exibicao";
import { lerConfigGeo, RAIO_MAX_M, RAIO_MIN_M } from "@/lib/frequencia/formularios";
import { JUROS_MAXIMO, lerRegraAtraso, MULTA_MAXIMA, valorComAtraso } from "@/lib/atraso";
import { money } from "@/lib/format";
import { aplicarRegraAtrasoAbertasFn } from "@/services/regra-atraso.functions";
import { academiaAtualFn, salvarMarcaAcademiaFn, enviarLogoAcademiaFn } from "@/services/academia.functions";
import { MarcaAcademia } from "@/components/brand/MarcaAcademia";
import { logoDoArquivo } from "@/lib/logo-arquivo";

export const Route = createFileRoute("/_authenticated/_admin/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações — FlowFight Academy" },
      { name: "description", content: "Localização da academia para o check-in pelo celular." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConfiguracoesPage,
});

function ConfiguracoesPage() {
  const { isAdminMaster, loading } = useAuth();

  if (loading) return null;

  if (!isAdminMaster) {
    throw redirect({ to: "/acesso-negado" });
  }

  return (
    <AppShell>
      <PageHeader
        title="Configurações"
        description="Multa e juros por atraso, e a localização usada para validar o check-in pelo celular."
      />
      <MarcaDaAcademiaForm />
      <div className="h-6" />
      <RecebimentoDaAcademia />
      <div className="h-6" />
      <MultaJurosForm />
      <div className="h-6" />
      <GeolocalizacaoForm />
    </AppShell>
  );
}

function GeolocalizacaoForm() {
  const qc = useQueryClient();
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [raio, setRaio] = useState("150");
  const [localizando, setLocalizando] = useState(false);
  const [precisaoLida, setPrecisaoLida] = useState<number | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["academy-geo"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academy_settings")
        .select("latitude, longitude, geo_radius_m")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!data) return;
    setLatitude(data.latitude === null ? "" : String(data.latitude));
    setLongitude(data.longitude === null ? "" : String(data.longitude));
    setRaio(String(data.geo_radius_m));
  }, [data]);

  const salvar = useMutation({
    mutationFn: async () => {
      const lido = lerConfigGeo({ latitude, longitude, raio });
      if (!lido.ok) throw new Error(lido.erro);
      const { error } = await supabase.from("academy_settings").upsert({ id: true, ...lido.valor });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Localização salva.");
      void qc.invalidateQueries({ queryKey: ["academy-geo"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function usarMinhaLocalizacao() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      toast.error(MENSAGEM_SEM_GEOLOCALIZACAO);
      return;
    }
    setLocalizando(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setPrecisaoLida(Math.round(pos.coords.accuracy));
        setLocalizando(false);
      },
      (erro) => {
        toast.error(mensagemErroGeolocalizacao(erro.code));
        setLocalizando(false);
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }

  if (isLoading) return <Skeleton className="h-64 w-full" />;
  const semLocalizacao = latitude.trim() === "" && longitude.trim() === "";

  return (
    <form
      className="max-w-2xl space-y-5 rounded-lg border border-border bg-card p-6"
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate();
      }}
    >
      <div>
        <h2 className="text-lg">Ponto da academia</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          O aluno só consegue fazer check-in dentro do raio abaixo, com o GPS do celular preciso
          (até 100 m de erro). Deixe latitude e longitude vazias para desligar o check-in pelo
          celular.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="eyebrow mb-1.5 block text-muted-foreground">Latitude</span>
          <Input
            inputMode="decimal"
            value={latitude}
            onChange={(e) => setLatitude(e.target.value)}
            placeholder="-23,550520"
          />
        </label>
        <label className="block text-sm">
          <span className="eyebrow mb-1.5 block text-muted-foreground">Longitude</span>
          <Input
            inputMode="decimal"
            value={longitude}
            onChange={(e) => setLongitude(e.target.value)}
            placeholder="-46,633308"
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={usarMinhaLocalizacao}
          disabled={localizando}
        >
          {localizando ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <LocateFixed className="mr-2 h-4 w-4" />
          )}
          Usar minha localização atual
        </Button>
        {precisaoLida !== null && (
          <span className="text-xs text-muted-foreground">
            Posição lida com precisão de cerca de {precisaoLida} m. Faça isso de dentro da academia.
          </span>
        )}
      </div>

      <label className="block max-w-xs text-sm">
        <span className="eyebrow mb-1.5 block text-muted-foreground">Raio (metros)</span>
        <Input
          type="number"
          inputMode="numeric"
          min={RAIO_MIN_M}
          max={RAIO_MAX_M}
          step={1}
          value={raio}
          onChange={(e) => setRaio(e.target.value)}
        />
        <span className="mt-1 block text-xs text-muted-foreground">
          De {RAIO_MIN_M} a {RAIO_MAX_M} m. O padrão é 150 m.
        </span>
      </label>

      {semLocalizacao && (
        <p className="rounded-md border border-border bg-background p-3 text-sm text-muted-foreground">
          Sem coordenadas, o check-in pelo celular fica indisponível para os alunos.
        </p>
      )}

      <Button type="submit" disabled={salvar.isPending}>
        {salvar.isPending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Save className="mr-2 h-4 w-4" />
        )}
        Salvar
      </Button>
    </form>
  );
}

function MultaJurosForm() {
  const qc = useQueryClient();
  const aplicarFn = useServerFn(aplicarRegraAtrasoAbertasFn);
  const [multa, setMulta] = useState("2");
  const [juros, setJuros] = useState("1");

  const { data, isLoading } = useQuery({
    queryKey: ["academy-atraso"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("academy_settings")
        .select("multa_percent, juros_mensal_percent")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  useEffect(() => {
    if (!data) return;
    setMulta(String(data.multa_percent).replace(".", ","));
    setJuros(String(data.juros_mensal_percent).replace(".", ","));
  }, [data]);

  const lida = lerRegraAtraso(multa, juros);
  const exemplo = lida.ok ? valorComAtraso(130, 10, lida.valor) : null;

  const salvar = useMutation({
    mutationFn: async () => {
      if (!lida.ok) throw new Error(lida.erro);
      const { error } = await supabase
        .from("academy_settings")
        .upsert({ id: true, multa_percent: lida.valor.multa, juros_mensal_percent: lida.valor.jurosMensal });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Multa e juros salvos. Valem para as próximas cobranças.");
      void qc.invalidateQueries({ queryKey: ["academy-atraso"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const aplicar = useMutation({
    mutationFn: () => aplicarFn(),
    onSuccess: (r) =>
      r.falhas
        ? toast.warning(`${r.atualizadas} cobrança(s) atualizada(s) e ${r.falhas} com erro.`)
        : toast.success(`${r.atualizadas} cobrança(s) em aberto atualizada(s).`),
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  return (
    <form
      className="max-w-2xl space-y-5 rounded-lg border border-border bg-card p-6"
      onSubmit={(e) => {
        e.preventDefault();
        salvar.mutate();
      }}
    >
      <div>
        <h2 className="text-lg">Multa e juros por atraso</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Vão direto para a cobrança: quem pagar o PIX ou o boleto depois do vencimento vê o valor já
          atualizado. Quanto mais claro isso for, menos atraso. Os limites são os da lei para contrato de consumo.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="eyebrow mb-1.5 block text-muted-foreground">Multa por atraso (%)</span>
          <Input inputMode="decimal" value={multa} onChange={(e) => setMulta(e.target.value)} placeholder="2" />
          <span className="mt-1 block text-xs text-muted-foreground">
            Cobrada uma vez sobre o valor, no primeiro dia de atraso. Até {MULTA_MAXIMA}%.
          </span>
        </label>
        <label className="block text-sm">
          <span className="eyebrow mb-1.5 block text-muted-foreground">Juros de mora (% ao mês)</span>
          <Input inputMode="decimal" value={juros} onChange={(e) => setJuros(e.target.value)} placeholder="1" />
          <span className="mt-1 block text-xs text-muted-foreground">
            Cresce um pouco a cada dia de atraso (proporcional). Até {JUROS_MAXIMO}% ao mês.
          </span>
        </label>
      </div>

      <div className="rounded-md border border-border bg-background p-4 text-sm">
        {exemplo ? (
          <>
            <p className="font-medium">Exemplo: mensalidade de R$ 130,00 paga com 10 dias de atraso</p>
            <p className="mt-1 text-muted-foreground">
              Multa {money(exemplo.multa)} + juros {money(exemplo.juros)} ={" "}
              <strong className="text-foreground">{money(exemplo.total)}</strong>
            </p>
          </>
        ) : (
          <p className="text-destructive">{lida.ok ? "" : lida.erro}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={salvar.isPending || !lida.ok}>
          {salvar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Salvar
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={aplicar.isPending || salvar.isPending}
          onClick={() => aplicar.mutate()}
          title="Salve antes. Atualiza as cobranças que já estão em aberto."
        >
          {aplicar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Aplicar às cobranças em aberto
        </Button>
      </div>
    </form>
  );
}

function MarcaDaAcademiaForm() {
  const qc = useQueryClient();
  const lerMarca = useServerFn(academiaAtualFn);
  const salvarMarca = useServerFn(salvarMarcaAcademiaFn);
  const [logoUrl, setLogoUrl] = useState("");
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [corPrimaria, setCorPrimaria] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [endereco, setEndereco] = useState("");
  const { data: marca, isLoading, isError, refetch } = useQuery({ queryKey: ["marca-academia"], queryFn: () => lerMarca() });
  const [hidratado, setHidratado] = useState(false);
  useEffect(() => {
    if (!marca || hidratado) return;
    setHidratado(true);
    setLogoUrl(marca.logoUrl ?? "");
    setCorPrimaria(marca.corPrimaria ?? "");
    setWhatsapp(marca.whatsapp ?? "");
    setEndereco(marca.endereco ?? "");
  }, [marca, hidratado]);
  const enviarLogo = useServerFn(enviarLogoAcademiaFn);
  const trocarLogo = useMutation({
    mutationFn: async (arquivo: File | null) => enviarLogo({ data: { imagem: arquivo ? await logoDoArquivo(arquivo) : null } }),
    onSuccess: ({ logoUrl: nova }) => {
      setLogoUrl(nova ?? "");
      toast.success(nova ? "Logo enviada e salva." : "Logo removida.");
      void qc.invalidateQueries({ queryKey: ["marca-academia"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const salvar = useMutation({
    mutationFn: () => salvarMarca({ data: { logoUrl, corPrimaria, whatsapp, endereco } }),
    onSuccess: () => {
      toast.success("Marca da academia salva. As páginas públicas já mostram a sua cara.");
      void qc.invalidateQueries({ queryKey: ["marca-academia"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  if (isLoading) return <Skeleton className="h-64 w-full" />;
  if (isError || !marca) {
    return (
      <div className="max-w-2xl rounded-lg border border-border bg-card p-6">
        <h2 className="text-lg">Marca da academia</h2>
        <p className="mt-1 text-sm text-muted-foreground">Não foi possível carregar a marca atual. Para não apagar nada por engano, o formulário fica fechado até carregar.</p>
        <Button type="button" variant="outline" className="mt-4" onClick={() => void refetch()}>Tentar de novo</Button>
      </div>
    );
  }

  const campo = (rotulo: string, valor: string, mudar: (v: string) => void, placeholder: string, ajuda: string) => (
    <label className="block text-sm">
      <span className="eyebrow mb-1.5 block text-muted-foreground">{rotulo}</span>
      <Input value={valor} onChange={(e) => mudar(e.target.value)} placeholder={placeholder} />
      <span className="mt-1 block text-xs text-muted-foreground">{ajuda}</span>
    </label>
  );
  return (
    <form
      className="max-w-2xl space-y-5 rounded-lg border border-border bg-card p-6"
      onSubmit={(e) => { e.preventDefault(); salvar.mutate(); }}
    >
      <div>
        <h2 className="text-lg">Marca da academia</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Nome, logo, cor e contato que aparecem nas suas páginas públicas: matrícula, aula experimental, loja e 2ª via. Endereço e WhatsApp aparecem na página da academia e na loja.
          Sem logo, aparece a inicial do nome na sua cor.
        </p>
      </div>
      {marca && <MarcaAcademia marca={{ ...marca, logoUrl: logoUrl || null, corPrimaria: corPrimaria || null }} />}
      <div className="text-sm">
        <span className="eyebrow mb-1.5 block text-muted-foreground">Logo da academia</span>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="min-h-11" disabled={trocarLogo.isPending} onClick={() => arquivoRef.current?.click()}>
            {trocarLogo.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            {logoUrl ? "Trocar logo" : "Enviar logo"}
          </Button>
          {logoUrl && (
            <Button type="button" variant="ghost" className="min-h-11" disabled={trocarLogo.isPending} onClick={() => trocarLogo.mutate(null)}>
              Remover
            </Button>
          )}
        </div>
        <input
          ref={arquivoRef}
          type="file"
          accept="image/*"
          className="hidden"
          aria-label="Arquivo da logo"
          onChange={(e) => {
            const arquivo = e.target.files?.[0];
            e.target.value = "";
            if (arquivo) trocarLogo.mutate(arquivo);
          }}
        />
        <span className="mt-1 block text-xs text-muted-foreground">Escolha uma foto ou imagem do aparelho. Ela é reduzida e salva na hora. PNG com fundo transparente fica melhor.</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {campo("Cor principal", corPrimaria, setCorPrimaria, "#0e3a5d", "No formato #rrggbb.")}
        {campo("WhatsApp da academia", whatsapp, setWhatsapp, "(61) 99999-9999", "Aparece como contato nas páginas públicas.")}
        {campo("Endereço", endereco, setEndereco, "Rua, número, bairro, cidade", "Aparece no rodapé das páginas públicas.")}
      </div>
      <Button type="submit" disabled={salvar.isPending}>
        {salvar.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        Salvar marca
      </Button>
    </form>
  );
}
