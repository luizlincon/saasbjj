import { createFileRoute, redirect } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Loader2, LocateFixed, Save } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { MENSAGEM_SEM_GEOLOCALIZACAO, mensagemErroGeolocalizacao } from "@/lib/frequencia/exibicao";
import { lerConfigGeo, RAIO_MAX_M, RAIO_MIN_M } from "@/lib/frequencia/formularios";

export const Route = createFileRoute("/_authenticated/_admin/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações — Progressive BJJ" },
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
        description="Localização da academia usada para validar o check-in feito pelo celular do aluno."
      />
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
