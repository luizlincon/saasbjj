import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Eye, Medal, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { beltLabel, type Belt } from "@/lib/checkmat";
import { acompanharAlunoFn, buscarAlunosDaEquipeFn } from "@/services/quest-equipe.functions";
import { FaixaDoAluno } from "./FaixaDoAluno";

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const rotuloDoMes = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1] ?? mes;
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const campo =
  "h-11 w-full rounded-md border border-border bg-background px-3 text-sm outline-none focus:border-primary";

/**
 * Painel da equipe: o professor (com a permissão "Ver alunos") ou a administração acompanha a evolução de um aluno no Quest. É SÓ LEITURA:
 * ver isto não gera desafio, não concede medalha, não libera baú e não credita GÁS. Nunca mostra valores financeiros.
 */
export function AcompanharAluno() {
  const buscar = useServerFn(buscarAlunosDaEquipeFn);
  const acompanhar = useServerFn(acompanharAlunoFn);
  const [texto, setTexto] = useState("");
  const [termo, setTermo] = useState("");
  const [escolhido, setEscolhido] = useState<string | null>(null);

  // Espera o professor parar de digitar antes de consultar.
  useEffect(() => {
    const t = setTimeout(() => setTermo(texto.trim()), 300);
    return () => clearTimeout(t);
  }, [texto]);

  const lista = useQuery({
    queryKey: ["quest-equipe", "busca", termo],
    enabled: termo.length >= 2 && !escolhido,
    retry: false,
    queryFn: () => buscar({ data: { busca: termo } }),
  });
  const resumo = useQuery({
    queryKey: ["quest-equipe", "aluno", escolhido],
    enabled: !!escolhido,
    retry: false,
    queryFn: () => acompanhar({ data: { studentId: escolhido! } }),
  });

  const a = resumo.data;
  const semPermissao = lista.isError || resumo.isError;

  return (
    <section
      className="mb-6 rounded-xl border border-border bg-card p-4"
      aria-labelledby="acompanhar-titulo"
    >
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4" aria-hidden />
        <h2 id="acompanhar-titulo" className="font-display text-lg">
          Acompanhar aluno
        </h2>
      </div>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        <Eye className="h-3.5 w-3.5" aria-hidden /> Somente leitura: olhar aqui não gera nada para o
        aluno e não mostra valores financeiros.
      </p>

      <input
        className={`${campo} mt-3`}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setEscolhido(null);
        }}
        placeholder="Digite o nome do aluno (2 letras ou mais)"
        aria-label="Buscar aluno"
      />

      {semPermissao && (
        <p className="mt-2 text-sm text-muted-foreground">
          Você não tem a permissão “Ver alunos”. Peça à administração em Colaboradores.
        </p>
      )}

      {!escolhido && termo.length >= 2 && !lista.isError && (
        <ul className="mt-2 max-h-56 divide-y divide-border overflow-auto rounded-md border border-border">
          {lista.isPending ? (
            <li className="p-2 text-sm text-muted-foreground">Buscando…</li>
          ) : (lista.data ?? []).length === 0 ? (
            <li className="p-2 text-sm text-muted-foreground">Nenhum aluno encontrado.</li>
          ) : (
            (lista.data ?? []).map((x) => (
              <li key={x.id}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-muted md:min-h-0"
                  onClick={() => setEscolhido(x.id)}
                >
                  <span className="min-w-0 truncate">{x.nome}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {beltLabel(x.faixa as Belt, x.grau)}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}

      {escolhido && resumo.isPending && !resumo.isError && (
        <Skeleton className="mt-3 h-48 w-full" />
      )}
      {escolhido && resumo.isSuccess && !a && (
        <p className="mt-3 text-sm text-muted-foreground">Não encontrei esse aluno.</p>
      )}

      {a && (
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="min-w-0">
              <p className="font-display text-xl">{a.nome}</p>
              <p className="text-xs text-muted-foreground">
                {a.tipo === "kids" ? "Kids" : "Adulto"} · matrícula {a.status}
              </p>
              <div className="mt-3">
                <FaixaDoAluno faixa={a.faixa as Belt} grau={a.grau} grande />
              </div>
              {a.graduacao && a.graduacao.ciclo.marco !== "faixa_final" && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Ciclo de {a.graduacao.ciclo.mesesPorCiclo} meses:{" "}
                  {dataBR(a.graduacao.ciclo.inicioISO)} a {dataBR(a.graduacao.ciclo.fimISO)} ·{" "}
                  {a.graduacao.ciclo.prontoParaAvaliar ? (
                    <strong className="text-foreground">ciclo fechado, pronto para avaliar</strong>
                  ) : (
                    `${a.graduacao.ciclo.diasRestantes} dias para fechar`
                  )}{" "}
                  · {a.graduacao.ciclo.presencasNoCiclo} presenças no ciclo
                </p>
              )}
            </div>

            <dl className="grid grid-cols-2 gap-3 self-start">
              <div className="rounded-lg border border-border p-3">
                <dt className="text-xs text-muted-foreground">GÁS</dt>
                <dd className="num font-display text-2xl">{a.gas}</dd>
                <dd className="text-xs text-muted-foreground">nível {a.nivel.nivel}</dd>
              </div>
              <div className="rounded-lg border border-border p-3">
                <dt className="text-xs text-muted-foreground">Presenças</dt>
                <dd className="num font-display text-2xl">{a.presencas}</dd>
                <dd className="text-xs text-muted-foreground">
                  {a.sequenciaSemanas} {a.sequenciaSemanas === 1 ? "semana" : "semanas"} seguidas
                </dd>
              </div>
              <div className="col-span-2 rounded-lg border border-border p-3">
                <dt className="text-xs text-muted-foreground">Neste mês</dt>
                <dd className="text-sm">
                  <strong className="num">{a.evolucao.presencasNoMes}</strong> treinos
                  {a.evolucao.meta !== null && ` de uma meta de ${a.evolucao.meta}`} · mês passado
                  até hoje: <span className="num">{a.evolucao.mesAnteriorAteHoje}</span>
                </dd>
              </div>
            </dl>
          </div>

          <div>
            <p className="text-xs text-muted-foreground">Presenças por mês (últimos 6)</p>
            <ul className="mt-1.5 flex gap-2" aria-label="Presenças por mês">
              {a.evolucao.historico.map((h) => (
                <li
                  key={h.mes}
                  className="flex-1 rounded-md border border-border py-1.5 text-center"
                >
                  <span className="num block text-sm font-semibold">{h.presencas}</span>
                  <span className="text-[10px] uppercase text-muted-foreground">
                    {rotuloDoMes(h.mes)}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Medal className="h-3.5 w-3.5" aria-hidden /> Medalhas ({a.totalDeMedalhas})
              </p>
              {a.medalhas.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">Nenhuma ainda.</p>
              ) : (
                <ul className="mt-1 space-y-0.5 text-sm">
                  {a.medalhas.map((m, i) => (
                    <li key={`${m.nome}-${i}`}>
                      {m.nome}{" "}
                      <span className="text-xs text-muted-foreground">
                        · {dataBR(m.em)}
                        {m.origem === "manual" ? " · concedida pela equipe" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Baús ({a.baus.fechados} para abrir)</p>
              {a.baus.abertos.length === 0 ? (
                <p className="mt-1 text-sm text-muted-foreground">Nenhum aberto ainda.</p>
              ) : (
                <ul className="mt-1 space-y-0.5 text-sm">
                  {a.baus.abertos.map((b, i) => (
                    <li key={`${b.data}-${i}`}>
                      {b.categoria}{" "}
                      <span className="text-xs text-muted-foreground">
                        · {b.item ?? "bônus de GÁS"} · {dataBR(b.data)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {a.graduacao && a.graduacao.historico.length > 0 && (
            <details className="rounded-lg border border-border bg-background/60 p-3">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold md:min-h-0">
                Histórico de graduações ({a.graduacao.historico.length})
              </summary>
              <ol className="mt-2 space-y-1">
                {a.graduacao.historico.map((h, i) => (
                  <li
                    key={`${h.data}-${h.faixa}-${h.grau}-${i}`}
                    className="flex justify-between gap-3 text-sm"
                  >
                    <span>{beltLabel(h.faixa as Belt, h.grau)}</span>
                    <span className="num text-xs text-muted-foreground">{dataBR(h.data)}</span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
