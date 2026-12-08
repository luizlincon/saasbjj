import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { GRUPOS_DE_CHAVES, TODAS_AS_CHAVES } from "@/lib/avisos/chaves";
import { definirChavesDeAvisos, listarChavesDeAvisos } from "@/services/avisos/avisos.functions";

/**
 * Chaves de liga/desliga de cada aviso (WhatsApp e e-mail). Desligado = nada daquele tipo sai; os avisos ficam na fila e expiram
 * sozinhos (ao religar não sai um monte de uma vez). Serve para manter tudo parado até o sistema estar redondo.
 */
export function ChavesDeAvisos() {
  const listar = useServerFn(listarChavesDeAvisos);
  const definir = useServerFn(definirChavesDeAvisos);
  const cliente = useQueryClient();
  const [ocupado, setOcupado] = useState<string | null>(null);
  const consulta = useQuery({ queryKey: ["avisos-chaves"], queryFn: () => listar() });

  async function mudar(chaves: string[], ligado: boolean, rotulo: string) {
    setOcupado(rotulo);
    try {
      await definir({ data: { chaves, ligado } });
      await cliente.invalidateQueries({ queryKey: ["avisos-chaves"] });
    } catch (erro) {
      toast.error(erro instanceof Error ? erro.message : "Não foi possível mudar a chave.");
    } finally {
      setOcupado(null);
    }
  }

  const estado = consulta.data?.chaves;
  const desligadas = estado ? TODAS_AS_CHAVES.filter((c) => !estado[c]).length : 0;

  return (
    <section className="mb-6 rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg">Chaves dos avisos</h2>
          <p className="text-sm text-muted-foreground">
            Ligue ou desligue cada aviso. Desligado, nada daquele tipo é enviado (WhatsApp e e-mail); o que já estava na fila expira sozinho.
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={!estado || ocupado !== null} onClick={() => void mudar(TODAS_AS_CHAVES, false, "todos")}>
            Desligar todos
          </Button>
          <Button size="sm" variant="outline" disabled={!estado || ocupado !== null} onClick={() => void mudar(TODAS_AS_CHAVES, true, "todos")}>
            Ligar todos
          </Button>
        </div>
      </div>

      {consulta.isLoading || !estado ? (
        <Skeleton className="h-40 w-full" />
      ) : (
        <>
          {consulta.data && !consulta.data.disponivel && (
            <p className="mb-3 rounded-md border border-border bg-background px-3 py-2 text-sm text-muted-foreground">
              Falta aplicar a migration das chaves (20261208100000_avisos_chaves). Enquanto isso todos os avisos seguem ligados e as chaves não funcionam.
            </p>
          )}
          <p className="mb-3 text-sm">
            {desligadas === 0 ? "Todos os avisos estão ligados." : `${desligadas} de ${TODAS_AS_CHAVES.length} avisos desligados.`}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            {GRUPOS_DE_CHAVES.map((g) => (
              <div key={g.grupo} className="rounded-md border border-border p-3">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{g.grupo}</h3>
                <ul className="space-y-2">
                  {g.chaves.map((c) => (
                    <li key={c.chave} className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-sm font-medium">{c.titulo}</div>
                        <div className="text-xs text-muted-foreground">{c.descricao}</div>
                      </div>
                      <Switch
                        aria-label={`${c.titulo}: ${estado[c.chave] ? "ligado" : "desligado"}`}
                        checked={estado[c.chave]}
                        disabled={ocupado !== null}
                        onCheckedChange={(v) => void mudar([c.chave], v, c.chave)}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
