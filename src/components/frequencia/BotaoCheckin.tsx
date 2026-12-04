import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CheckCircle2, Loader2, MapPin, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MENSAGEM_SEM_GEOLOCALIZACAO, mensagemErroGeolocalizacao, passosDaLocalizacao } from "@/lib/frequencia/exibicao";
import { sistemaDoAparelho } from "@/lib/instalar-app";
import type { MensagemCheckin } from "@/lib/frequencia/mensagens";
import { fazerCheckinGeo } from "@/services/frequencia.functions";

/** Pede a posição ao aparelho com GPS de alta precisão; rejeita com `{ code }` (ver `mensagemErroGeolocalizacao`). */
function obterPosicao(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 20_000,
      maximumAge: 0,
    });
  });
}

const FALHA_GENERICA = "Não foi possível registrar agora. Tente de novo ou procure a recepção.";

/**
 * "Fazer check-in": confere a localização do celular com a da academia (o servidor decide) e registra a presença
 * pelas mesmas regras da biometria. Para responsável com mais de um aluno, escolhe-se quem treina. As mensagens
 * vêm prontas do servidor e nunca falam de pagamento.
 */
export function BotaoCheckin({ alunos }: { alunos: Array<{ id: string; nome: string }> }) {
  const qc = useQueryClient();
  const checkin = useServerFn(fazerCheckinGeo);
  const [escolhido, setEscolhido] = useState<string>(alunos[0]?.id ?? "");
  const [resultado, setResultado] = useState<MensagemCheckin | null>(null);
  const [erroLocal, setErroLocal] = useState<number | null>(null);

  const alvo = alunos.find((a) => a.id === escolhido) ?? alunos[0];

  const fazer = useMutation({
    mutationFn: async (): Promise<MensagemCheckin> => {
      setErroLocal(null);
      if (!alvo) return { ok: false, texto: FALHA_GENERICA };
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        return { ok: false, texto: MENSAGEM_SEM_GEOLOCALIZACAO };
      }
      let posicao: GeolocationPosition;
      try {
        posicao = await obterPosicao();
      } catch (erro) {
        setErroLocal((erro as GeolocationPositionError)?.code ?? null);
        return {
          ok: false,
          texto: mensagemErroGeolocalizacao((erro as GeolocationPositionError)?.code),
        };
      }
      try {
        return await checkin({
          data: {
            studentId: alvo.id,
            latitude: posicao.coords.latitude,
            longitude: posicao.coords.longitude,
            precisaoM: posicao.coords.accuracy,
          },
        });
      } catch {
        return { ok: false, texto: FALHA_GENERICA };
      }
    },
    onSuccess: (r) => {
      setResultado(r);
      if (r.ok) void qc.invalidateQueries({ queryKey: ["minha-evolucao"] });
    },
  });

  const sistema =
    typeof navigator === "undefined" ? "outro" : sistemaDoAparelho(navigator.userAgent, navigator.maxTouchPoints);
  const passos = erroLocal === null ? [] : passosDaLocalizacao(erroLocal, sistema);

  if (alunos.length === 0) return null;

  return (
    <div className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 text-center shadow-elevate sm:p-8">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 h-48 bg-[radial-gradient(closest-side,oklch(1_0_0/0.10),transparent)]" />
      <p className="eyebrow relative text-muted-foreground">Chegou na academia?</p>
      <div className="relative mt-4 flex justify-center">
        <span aria-hidden className={`absolute inset-x-6 inset-y-0 rounded-full bg-primary/25 blur-xl ${fazer.isPending ? "animate-pulse" : ""}`} />
        <Button
          onClick={() => fazer.mutate()}
          disabled={fazer.isPending || !alvo}
          className="relative h-16 w-full max-w-sm rounded-full text-lg font-bold tracking-wide active:scale-[0.98]"
        >
          {fazer.isPending ? <Loader2 className="mr-2 h-6 w-6 animate-spin" /> : <MapPin className="mr-2 h-6 w-6" />}
          {fazer.isPending ? "Localizando..." : "Cheguei!"}
        </Button>
      </div>
      <p className="relative mt-3 text-xs text-muted-foreground">
        Toque ao chegar para registrar sua presença. Precisa estar na academia, com a localização do celular ligada.
      </p>

      {alunos.length > 1 && (
        <label className="relative mt-4 block text-left text-sm">
          <span className="eyebrow mb-1.5 block text-muted-foreground">Quem vai treinar</span>
          <select
            value={alvo?.id}
            onChange={(e) => {
              setEscolhido(e.target.value);
              setResultado(null);
              setErroLocal(null);
            }}
            className="h-11 w-full rounded-xl border border-input bg-background px-3 text-base md:text-sm"
          >
            {alunos.map((a) => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
        </label>
      )}

      {resultado && (
        <p
          role="status"
          className={`relative mt-4 flex items-start gap-2 rounded-2xl border p-3 text-left text-sm ${
            resultado.ok
              ? "border-accent/30 bg-accent/10 text-foreground"
              : "border-destructive/30 bg-destructive/10 text-foreground"
          }`}
        >
          {resultado.ok ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          ) : (
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          )}
          <span>{resultado.texto}</span>
        </p>
      )}

      {!resultado?.ok && passos.length > 0 && (
        <div className="relative mt-3 rounded-2xl border border-border bg-background/60 p-3 text-left text-sm">
          <p className="font-medium">Como liberar a localização</p>
          <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-muted-foreground">
            {passos.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
