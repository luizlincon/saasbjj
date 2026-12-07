import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";

/* eslint-disable @typescript-eslint/no-explicit-any */
const db = supabase as unknown as {
  rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: any; error: any }>;
};
/* eslint-enable @typescript-eslint/no-explicit-any */

const PAGINA = 50;
const CATEGORIAS = [
  { id: "", rotulo: "Tudo" },
  { id: "configuracao", rotulo: "Configuração" },
  { id: "ajuste_gas", rotulo: "Ajustes de GÁS" },
  { id: "gas", rotulo: "GÁS" },
  { id: "desafio", rotulo: "Desafios" },
  { id: "bau", rotulo: "Baús" },
  { id: "medalha", rotulo: "Medalhas" },
  { id: "graduacao", rotulo: "Graduações" },
] as const;
const ROTULO: Record<string, string> = Object.fromEntries(
  CATEGORIAS.filter((c) => c.id).map((c) => [c.id, c.rotulo]),
);

interface Registro {
  ocorreu_em: string;
  categoria: string;
  ator: string | null;
  ator_nome: string | null;
  aluno_nome: string | null;
  resumo: string;
  detalhe: Record<string, unknown> | null;
}

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  });
const campo =
  "h-9 rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";

/**
 * Linha do tempo única do Quest (só a administração vê, só leitura): mudanças de configuração, ajustes de GÁS, créditos de GÁS, desafios,
 * baús, medalhas e graduações. Cada fonte devolve as suas mais novas; aqui elas são juntadas, ordenadas e fatiadas em páginas.
 */
export function AuditoriaAdmin() {
  const [categoria, setCategoria] = useState<string>("");
  const [itens, setItens] = useState<Registro[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [fim, setFim] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(
    async (recomecar: boolean, atuais: Registro[]) => {
      setCarregando(true);
      setErro(null);
      const antes = recomecar || atuais.length === 0 ? null : atuais[atuais.length - 1]!.ocorreu_em;
      const { data, error } = await db.rpc("quest_auditoria_geral", {
        _limite: PAGINA,
        _antes: antes,
        _categoria: categoria || null,
      });
      if (error) {
        setErro(
          String(error.message ?? "").includes("function")
            ? "A auditoria ainda não foi ativada. Aplique a migration 20261205160000_quest_admin no banco."
            : "Não foi possível carregar a auditoria agora.",
        );
        setCarregando(false);
        return;
      }
      // Cada fonte trouxe as suas PAGINA mais novas: as PAGINA mais novas de todas estão entre elas (e a próxima página começa no mais antigo daqui).
      const todos = ((data ?? []) as Registro[]).sort((a, b) =>
        b.ocorreu_em.localeCompare(a.ocorreu_em),
      );
      const pagina = todos.slice(0, PAGINA);
      setItens(recomecar ? pagina : [...atuais, ...pagina]);
      setFim(pagina.length < PAGINA);
      setCarregando(false);
    },
    [categoria],
  );

  useEffect(() => {
    void carregar(true, []);
  }, [carregar]);

  return (
    <section className="rounded-lg border border-border bg-card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-xl">Auditoria</h2>
        <label className="flex items-center gap-2 text-sm">
          Mostrar
          <select
            className={campo}
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
          >
            {CATEGORIAS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        Só leitura: nada aqui pode ser alterado nem apagado. Junta o que a administração mudou e o
        que o jogo registrou (GÁS, desafios, baús, medalhas e graduações).
      </p>

      {erro ? (
        <p className="mt-3 text-sm text-muted-foreground" role="alert">
          {erro}
        </p>
      ) : carregando && itens.length === 0 ? (
        <Skeleton className="mt-3 h-40 w-full" />
      ) : itens.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Nada registrado para este filtro ainda.
        </p>
      ) : (
        <>
          <ul className="mt-3 divide-y divide-border">
            {itens.map((r, i) => (
              <li key={`${r.ocorreu_em}-${i}`} className="py-2.5 text-sm">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
                    {ROTULO[r.categoria] ?? r.categoria}
                  </span>
                  <span className="min-w-0 flex-1">{r.resumo}</span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {quando(r.ocorreu_em)}
                  {r.aluno_nome ? ` · aluno: ${r.aluno_nome}` : ""}
                  {r.ator_nome ? ` · por ${r.ator_nome}` : ""}
                </p>
                {(r.categoria === "configuracao" || r.categoria === "ajuste_gas") && r.detalhe && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-muted-foreground">
                      Ver antes e depois
                    </summary>
                    <pre className="mt-1 max-h-48 overflow-auto rounded-md bg-background/70 p-2 text-[11px] leading-snug">
                      {JSON.stringify(r.detalhe, null, 2)}
                    </pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
          {!fim && (
            <Button
              className="mt-3"
              variant="outline"
              size="sm"
              disabled={carregando}
              onClick={() => void carregar(false, itens)}
            >
              {carregando ? "Carregando…" : "Carregar mais"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
