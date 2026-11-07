import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { CheckCircle2, Loader2, MapPin, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MENSAGEM_SEM_GEOLOCALIZACAO, mensagemErroGeolocalizacao } from "@/lib/frequencia/exibicao";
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

  const alvo = alunos.find((a) => a.id === escolhido) ?? alunos[0];

  const fazer = useMutation({
    mutationFn: async (): Promise<MensagemCheckin> => {
      if (!alvo) return { ok: false, texto: FALHA_GENERICA };
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        return { ok: false, texto: MENSAGEM_SEM_GEOLOCALIZACAO };
      }
      let posicao: GeolocationPosition;
      try {
        posicao = await obterPosicao();
      } catch (erro) {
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

  if (alunos.length === 0) return null;

  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg">Check-in na aula</h2>
          <p className="text-xs text-muted-foreground">
            Use quando estiver na academia, com a localização do celular ligada.
          </p>
        </div>
        <Button onClick={() => fazer.mutate()} disabled={fazer.isPending || !alvo}>
          {fazer.isPending ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <MapPin className="mr-2 h-4 w-4" />
          )}
          {fazer.isPending ? "Localizando..." : "Fazer check-in"}
        </Button>
      </div>

      {alunos.length > 1 && (
        <label className="mt-4 block text-sm">
          <span className="eyebrow mb-1.5 block text-muted-foreground">Quem vai treinar</span>
          <select
            value={alvo?.id}
            onChange={(e) => {
              setEscolhido(e.target.value);
              setResultado(null);
            }}
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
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
          className={`mt-4 flex items-start gap-2 rounded-md border p-3 text-sm ${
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
    </div>
  );
}
