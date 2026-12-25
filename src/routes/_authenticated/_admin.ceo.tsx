import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AppShell } from "@/components/layout/AppShell";
import { RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { BELTS } from "@/lib/checkmat";
import { dateBR, hojeISO, money } from "@/lib/format";
import { resumoFinanceiro } from "@/lib/painel";
import { periodoDoMes } from "@/lib/periodo";
import {
  METAS,
  anexarHistorico,
  cac,
  cobrancasValidas,
  maturidade,
  resumoCadastros,
  riscoCruzado,
  saudeDosDados,
  ultimasSaidas,
  type CancelamentoCeo,
  type TravaCeo,
  inadimplencia,
  ltv,
  mrr,
  ocupacaoPorTurma,
  permanenciaMedia,
  porFaixa,
  porPlano,
  presencaPorDiaDaSemana,
  resumoExperimentais,
  resumoFrequencia,
  retencao90,
  serieMensal,
  sinal,
  somarDias,
  ticketMedio,
  type AlunoCeo,
  type CobrancaCeo,
  type ExperimentalCeo,
  type MatriculaCeo,
  type PresencaCeo,
  type TurmaCeo,
} from "@/lib/ceo";
import {
  AnelProgresso,
  BarrasDuplas,
  Contador,
  Sparkline,
  BarrasHorizontais,
  BarrasMensais,
  CartaoKpi,
  Funil,
  Linha,
  MapaDaSemana,
  Rosca,
  Velocimetro,
} from "@/components/ceo/graficos";

export const Route = createFileRoute("/_authenticated/_admin/ceo")({
  head: () => ({
    meta: [
      { title: "CEO — FlowFight Academy" },
      { name: "description", content: "Visão executiva da academia: retenção, receita, captação e tatame." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CeoPage,
});

const LINHAS_POR_PAGINA = 1000;

/** `matricula_cancelamentos` ainda não está no `types.ts` gerado (a migration veio depois): cliente sem tipos só para ela. */
const semTipo = supabase as unknown as { from: (tabela: string) => any };

/** O banco devolve no máximo 1000 linhas por consulta: lê em páginas até acabar. */
async function lerTudo<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const tudo: T[] = [];
  for (let de = 0; ; de += LINHAS_POR_PAGINA) {
    const { data, error } = await pagina(de, de + LINHAS_POR_PAGINA - 1);
    if (error) throw new Error(error.message);
    tudo.push(...(data ?? []));
    if ((data?.length ?? 0) < LINHAS_POR_PAGINA) return tudo;
  }
}

const MES_CURTO = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
const rotuloMes = (mes: string) => MES_CURTO.format(new Date(`${mes}-01T12:00:00Z`)).replace(".", "");
const pct = (n: number | null) => (n === null ? "—" : `${String(n).replace(".", ",")}%`);
const dec = (n: number | null) => (n === null ? "—" : String(n).replace(".", ","));
const reaisCurto = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(".", ",")} mil` : String(Math.round(n)));

const NOME_FAIXA = new Map<string, string>(BELTS.map((b) => [b.value, b.label]));

function lerNumero(chave: string): number | null {
  try {
    const v = window.localStorage.getItem(chave);
    if (v === null || v === "") return null;
    const n = Number(v.replace(",", "."));
    return Number.isFinite(n) && n >= 0 ? n : null;
  } catch {
    return null;
  }
}
function guardarNumero(chave: string, valor: string) {
  try {
    window.localStorage.setItem(chave, valor);
  } catch {
    /* sem armazenamento: o valor vale só nesta tela */
  }
}

function CeoPage() {
  const hoje = hojeISO();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["ceo", hoje],
    staleTime: 60_000,
    queryFn: async () => {
      const desde6m = `${somarDias(hoje, -200).slice(0, 7)}-01`;
      const desde90 = somarDias(hoje, -90);
      const [alunos, matriculasBrutas, planos, cobrancasBrutas, presencas, turmas, experimentais, cancelamentos, travas] = await Promise.all([
        lerTudo<AlunoCeo>((de, ate) => supabase.from("students").select("id, status, belt, full_name").order("id").range(de, ate)),
        lerTudo<MatriculaCeo>((de, ate) =>
          supabase.from("enrollments").select("id, student_id, plan_id, status, monthly_amount, start_date, end_date, updated_at").order("id").range(de, ate),
        ),
        supabase.from("plans").select("id, name"),
        lerTudo<CobrancaCeo>((de, ate) =>
          supabase
            .from("charges")
            .select("amount, due_date, status, student_id, enrollment_id, paid_at")
            .or(`due_date.gte.${desde6m},status.in.(vencido,pendente)`)
            .order("id")
            .range(de, ate),
        ),
        lerTudo<PresencaCeo>((de, ate) =>
          supabase.from("attendance").select("student_id, attended_on, class_id").gte("attended_on", desde90).order("id").range(de, ate),
        ),
        supabase.from("classes").select("id, name, start_time, weekdays").eq("active", true),
        lerTudo<ExperimentalCeo>((de, ate) =>
          supabase.from("aulas_experimentais").select("status, data").gte("data", desde90).order("id").range(de, ate),
        ),
        lerTudo<CancelamentoCeo>((de, ate) => semTipo.from("matricula_cancelamentos").select("enrollment_id, cancelado_em, motivo").order("id").range(de, ate)),
        lerTudo<TravaCeo>((de, ate) => supabase.from("matricula_travas").select("enrollment_id, travada_em, destravada_em").order("id").range(de, ate)),
      ]);
      if (planos.error) throw planos.error;
      if (turmas.error) throw turmas.error;
      return {
        alunos,
        // O cancelamento não preenche `end_date`: o dia certo da saída e as pausas vêm das tabelas próprias.
        matriculas: anexarHistorico(matriculasBrutas, cancelamentos, travas),
        cancelamentos,
        planos: new Map((planos.data ?? []).map((p) => [p.id, p.name] as const)),
        // Cobrança de cadastro não finalizado não é dinheiro da academia (nem dívida): fora das contas financeiras.
        cobrancasBrutas,
        cobrancas: cobrancasValidas(cobrancasBrutas, matriculasBrutas),
        presencas,
        turmas: (turmas.data ?? []) as TurmaCeo[],
        experimentais,
      };
    },
  });

  // Dois números que o sistema ainda não guarda: o dono informa aqui (ficam neste navegador).
  const [investimento, setInvestimento] = useState<string>(() => (typeof window === "undefined" ? "" : String(lerNumero("ceo:investimento") ?? "")));
  const [capacidade, setCapacidade] = useState<string>(() => (typeof window === "undefined" ? "30" : String(lerNumero("ceo:capacidade") ?? 30)));

  const k = useMemo(() => {
    if (!data) return null;
    const { alunos, matriculas, planos, cobrancas, cobrancasBrutas, cancelamentos, presencas, turmas, experimentais } = data;
    const ativos = new Set(matriculas.filter((m) => m.status === "ativa").map((m) => m.student_id)).size;
    const serie = serieMensal(matriculas, cobrancas, hoje, 6);
    const atual = serie[serie.length - 1]!;
    const ticket = ticketMedio(matriculas);
    // Permanência e LTV só valem com histórico: com 2 semanas de dados a "média" é 0,1 mês e o LTV vira um número sem sentido.
    const historia = maturidade(matriculas, hoje);
    const permanencia = historia.diasDeHistorico >= 90 ? permanenciaMedia(matriculas, hoje) : null;
    const capNum = Number(capacidade.replace(",", ".")) || 30;
    return {
      ativos,
      serie,
      atual,
      mrr: mrr(matriculas),
      ticket,
      permanencia,
      ltv: ltv(ticket, permanencia),
      retencao: retencao90(matriculas, hoje),
      freq: resumoFrequencia(alunos, matriculas, presencas, hoje),
      semana: presencaPorDiaDaSemana(presencas, hoje),
      fin: resumoFinanceiro(cobrancas, hoje, periodoDoMes(hoje)),
      inad: inadimplencia(cobrancas, ativos, hoje),
      exp: resumoExperimentais(experimentais, hoje),
      ocupacao: ocupacaoPorTurma(turmas, presencas, hoje, capNum),
      faixas: porFaixa(alunos).map((f) => ({ ...f, rotulo: NOME_FAIXA.get(f.rotulo) ?? f.rotulo })),
      planos: porPlano(matriculas, planos),
      crescimento: atual.novos - atual.saidas,
      risco: riscoCruzado(alunos, matriculas, cobrancas, presencas, hoje),
      saidas: ultimasSaidas(matriculas, cancelamentos, alunos, planos),
      cadastros: resumoCadastros(matriculas, hoje),
      alertas: saudeDosDados(alunos, matriculas, cobrancasBrutas, presencas, hoje),
      hist: maturidade(matriculas, hoje),
      presencas30: presencas.filter((p) => p.attended_on > somarDias(hoje, -30)).length,
    };
  }, [data, hoje, capacidade]);

  const investimentoNum = investimento === "" ? null : Number(investimento.replace(",", "."));
  const cacMes = k ? cac(investimentoNum !== null && Number.isFinite(investimentoNum) ? investimentoNum : null, k.atual.novos) : null;

  return (
    <AppShell>
      <div className="ceo">
        <div className="ceo-aurora" aria-hidden />
        <div className="ceo-pontos" aria-hidden />

        <header className="mb-8 flex flex-wrap items-end justify-between gap-4" style={{ animation: "ceo-sobe .8s cubic-bezier(.2,.8,.2,1) both" }}>
          <div>
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-muted-foreground">
              <span className="ceo-vivo" aria-hidden /> Visão executiva · {dateBR(hoje)}
            </p>
            <h1 className="ceo-ouro mt-2 text-[clamp(3rem,8vw,5.5rem)] leading-[0.95] tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
              CEO
            </h1>
            <p className="mt-2 max-w-xl text-sm text-muted-foreground">O que está crescendo, o que está vazando e onde agir hoje: matrícula, cancelamento, atraso e tatame cruzados em um lugar só.</p>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="group inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] backdrop-blur transition hover:border-white/30 hover:bg-white/10 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : "transition-transform duration-500 group-hover:rotate-180"}`} />
            {isFetching ? "Atualizando" : "Atualizar"}
          </button>
        </header>

        {isLoading || !k ? (
          error ? (
            <p className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">Não consegui montar o painel: {(error as Error).message}</p>
          ) : (
            <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
              <div className="ceo-esqueleto h-64" />
              <div className="ceo-esqueleto h-64" />
              {Array.from({ length: 4 }, (_, i) => (
                <div key={i} className="ceo-esqueleto h-44 lg:col-span-1" />
              ))}
            </div>
          )
        ) : (
        <div className="space-y-12">
          {k.hist.primeiraMatricula && k.hist.diasDeHistorico < 90 && (
            <aside className="ceo-card p-4 text-sm" style={{ ["--sinal" as string]: "var(--warning)" }}>
              <p className="font-semibold">Histórico curto: {k.hist.diasDeHistorico} dias de dados (desde {dateBR(k.hist.primeiraMatricula)}).</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Cada indicador só aparece quando há base para ele: frequência a partir de {dateBR(k.hist.frequenciaDesde!)}, churn a partir de {dateBR(k.hist.churnDesde!)} e
                retenção de 90 dias a partir de {dateBR(k.hist.retencaoDesde!)}. As entradas do primeiro mês incluem a carga dos alunos que já treinavam antes do sistema.
              </p>
            </aside>
          )}

          {/* 1. Manchete */}
          <div className="ceo-grade grid gap-4 lg:grid-cols-[1.7fr_1fr]">
            <section className="ceo-card flex flex-col justify-between gap-6 p-6 sm:p-8" style={{ ["--sinal" as string]: "var(--ceo-ouro)" }}>
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">Receita recorrente mensal · MRR</p>
                <p className="ceo-ouro mt-3 text-[clamp(2.8rem,7vw,4.8rem)] leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
                  <Contador valor={k.mrr} formatar={(n) => money(n)} duracao={1600} />
                </p>
                <p className="mt-3 text-sm text-muted-foreground">
                  Projeção anual <span className="text-foreground">{money(k.mrr * 12)}</span> · soma das mensalidades das matrículas ativas
                </p>
              </div>
              <div>
                <Sparkline valores={k.serie.map((p) => p.recebido)} className="h-16" />
                <div className="mt-1 flex justify-between text-[10px] uppercase tracking-wider text-muted-foreground">
                  <span>{rotuloMes(k.serie[0]!.mes)}</span>
                  <span>recebido por mês · {rotuloMes(k.serie[k.serie.length - 1]!.mes)}</span>
                </div>
              </div>
            </section>
            <div className="ceo-grade grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
              <CartaoKpi
                titulo="Alunos ativos"
                valor={<Contador valor={k.ativos} />}
                meta={`${k.atual.novos} entradas e ${k.atual.saidas} saídas neste mês`}
                sinal={k.crescimento > 0 ? "bom" : k.crescimento === 0 ? "atencao" : "ruim"}
              />
              <CartaoKpi titulo="Ticket médio" valor={<Contador valor={k.ticket} formatar={(n) => money(n)} />} meta="MRR ÷ alunos ativos" />
              <CartaoKpi
                titulo="LTV estimado"
                valor={k.ltv === null ? "—" : <Contador valor={k.ltv} formatar={(n) => money(n)} />}
                meta={k.permanencia === null ? `Disponível a partir de ${k.hist.retencaoDesde ? dateBR(k.hist.retencaoDesde) : "—"} (90 dias de histórico)` : `Ticket × ${dec(k.permanencia)} meses de permanência`}
              />
            </div>
          </div>

          {/* 2. Retenção */}
          <Bloco n="01" titulo="Retenção e engajamento" subtitulo="O maior desafio do jiu-jitsu é perder o aluno nos primeiros meses.">
            <div className="ceo-grade grid gap-4 lg:grid-cols-3">
              <CartaoKpi
                titulo="Churn do mês"
                valor={pct(k.atual.churn)}
                sinal={sinal(k.atual.churn, METAS.churn)}
                meta={k.atual.churn === null ? `Disponível a partir de ${k.hist.churnDesde ? dateBR(k.hist.churnDesde) : "—"} (precisa de um mês fechado de histórico)` : "Meta: até 5% (limite saudável 7%)"}
                apoio="Saídas ÷ alunos que estavam no 1º dia do mês."
              >
                <Velocimetro valor={k.atual.churn} max={15} sinal={sinal(k.atual.churn, METAS.churn)} texto={pct(k.atual.churn)} rotulo="quanto menor, melhor" />
              </CartaoKpi>
              <CartaoKpi
                titulo="Retenção em 90 dias"
                valor={pct(k.retencao.taxa)}
                sinal={sinal(k.retencao.taxa, METAS.retencao90)}
                meta={k.retencao.coorte ? `${k.retencao.retidos} de ${k.retencao.coorte} chegaram ao 3º mês` : `Disponível a partir de ${k.hist.retencaoDesde ? dateBR(k.hist.retencaoDesde) : "—"} (90 dias de casa)`}
                apoio="Passou dos 90 dias, passou a barreira de condicionamento e técnica."
              >
                <Velocimetro valor={k.retencao.taxa} max={100} sinal={sinal(k.retencao.taxa, METAS.retencao90)} texto={pct(k.retencao.taxa)} rotulo="meta: acima de 70%" />
              </CartaoKpi>
              <CartaoKpi
                titulo="Frequência média semanal"
                valor={dec(k.freq.mediaSemanal)}
                sinal={sinal(k.freq.mediaSemanal, METAS.frequencia)}
                meta={k.freq.mediaSemanal === null ? `Disponível a partir de ${k.hist.frequenciaDesde ? dateBR(k.hist.frequenciaDesde) : "—"} (4 semanas de casa)` : `Treinos por semana, últimas 4 semanas (${k.freq.base} alunos)`}
                apoio="Quem treina menos de 2× por semana tem risco alto de cancelar em 60 dias."
              >
                <Velocimetro valor={k.freq.mediaSemanal} max={4} sinal={sinal(k.freq.mediaSemanal, METAS.frequencia)} texto={dec(k.freq.mediaSemanal)} rotulo="meta: 2× ou mais" />
              </CartaoKpi>
            </div>
            <div className="ceo-grade mt-4 grid gap-4 lg:grid-cols-2">
              <CartaoKpi titulo="Entradas × saídas" valor={`${k.atual.novos} / ${k.atual.saidas}`} meta="Matrículas que começaram e que terminaram, por mês">
                <BarrasDuplas pontos={k.serie.map((p) => ({ rotulo: rotuloMes(p.mes), a: p.novos, b: p.saidas }))} nomeA="Entradas" nomeB="Saídas" />
              </CartaoKpi>
              <CartaoKpi titulo="Tendência do churn" valor={pct(k.atual.churn)} meta="Por mês, em %. A linha tracejada é a meta de 5%">
                <Linha pontos={k.serie.map((p) => ({ rotulo: rotuloMes(p.mes), valor: p.churn }))} formatar={(n) => `${String(n).replace(".", ",")}%`} meta={5} />
              </CartaoKpi>
            </div>
            <div className="ceo-grade mt-4 grid gap-4 lg:grid-cols-2">
              <CartaoKpi titulo="Quanto cada aluno treina" valor={`${k.freq.totalEmRisco} em risco`} sinal={k.freq.totalEmRisco === 0 ? "bom" : k.freq.base && k.freq.totalEmRisco / k.freq.base > 0.3 ? "ruim" : "atencao"} meta="Alunos abaixo de 2 treinos por semana">
                <BarrasHorizontais
                  linhas={k.freq.faixas.map((f) => ({ rotulo: f.rotulo, valor: f.alunos, sinal: f.risco ? "ruim" : "bom" }))}
                  sufixo=" alunos"
                />
              </CartaoKpi>
              <CartaoKpi titulo="Quem chamar hoje" valor={k.freq.emRisco.length} meta="Mais tempo sem treinar primeiro" apoio="Um recado do professor nesta semana vale mais que qualquer promoção.">
                {k.freq.emRisco.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">Ninguém em risco agora.</p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {k.freq.emRisco.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-1.5">
                        <Link to="/alunos/$id" params={{ id: a.id }} className="min-w-0 truncate hover:underline">
                          {a.nome}
                        </Link>
                        <span className="num shrink-0 text-xs text-muted-foreground">
                          {a.diasSemTreinar === null ? "sem treino em 4 sem." : `${a.diasSemTreinar} d sem treinar`} · {dec(a.porSemana)}×/sem
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CartaoKpi>
            </div>
            <div className="ceo-grade mt-4 grid gap-4 lg:grid-cols-2">
              <CartaoKpi
                titulo="Risco cruzado: atraso × frequência"
                valor={k.risco.total}
                sinal={k.risco.comDoisSinais > 0 ? "ruim" : k.risco.total > 0 ? "atencao" : "bom"}
                meta={`${k.risco.comDoisSinais} com os dois sinais · ${money(k.risco.mrrEmRisco)} de mensalidade em jogo`}
                apoio="Atrasado E sem treinar é o cancelamento mais provável: ligue primeiro para quem aparece no topo."
              >
                {k.risco.lista.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">Ninguém com sinal de risco agora.</p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {k.risco.lista.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3 py-1.5">
                        <Link to="/alunos/$id" params={{ id: a.id }} className="min-w-0 truncate hover:underline">
                          {a.nome}
                        </Link>
                        <span className="flex shrink-0 gap-1.5 text-[11px]">
                          {a.atraso && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-destructive">{a.diasAtraso} d atraso · {money(a.valorAtraso)}</span>}
                          {a.baixaFrequencia && <span className="rounded-full bg-warning/15 px-2 py-0.5 text-warning">{dec(a.porSemana)}×/sem</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </CartaoKpi>
              <CartaoKpi titulo="Últimas saídas" valor={k.saidas.length} meta="Com tempo de casa, plano, valor e motivo" apoio="Os motivos vêm do campo digitado ao cancelar a matrícula. Quanto mais preenchido, mais o painel explica a evasão.">
                {k.saidas.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">Nenhum cancelamento registrado pela tela de matrícula.</p>
                ) : (
                  <ul className="divide-y divide-border text-sm">
                    {k.saidas.map((s) => (
                      <li key={`${s.quando}-${s.aluno}`} className="py-1.5">
                        <div className="flex items-baseline justify-between gap-3">
                          <span className="min-w-0 truncate font-medium">{s.aluno}</span>
                          <span className="num shrink-0 text-xs text-muted-foreground">{dateBR(s.quando)}</span>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {s.plano} · {money(s.mensalidade)}/mês · {s.diasDeCasa} dias de casa · {s.motivo ?? "sem motivo informado"}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </CartaoKpi>
            </div>
          </Bloco>

          {/* 3. Financeiro */}
          <Bloco n="02" titulo="Saúde financeira" subtitulo="Tatame cheio precisa virar dinheiro no caixa.">
            <div className="ceo-grade grid gap-4 lg:grid-cols-3">
              <CartaoKpi
                titulo="Inadimplência do mês"
                valor={pct(k.inad.taxaValor)}
                sinal={sinal(k.inad.taxaValor, METAS.inadimplencia)}
                meta={`${k.inad.alunosEmAtraso} alunos em atraso (${pct(k.inad.taxaAlunos)}) · dívida total ${money(k.inad.vencidoTotal)}`}
                apoio="Vencido do mês ÷ previsão do mês. Cobrança automática derruba para menos de 3%."
              >
                <Velocimetro valor={k.inad.taxaValor} max={20} sinal={sinal(k.inad.taxaValor, METAS.inadimplencia)} texto={pct(k.inad.taxaValor)} rotulo="meta: abaixo de 3%" />
              </CartaoKpi>
              <CartaoKpi titulo="Fechamento do mês" valor={money(k.fin.recebido)} meta={`de ${money(k.fin.receita)} previstos (cobranças que vencem neste mês)`} sinal={k.fin.receita ? sinal((k.fin.recebido / k.fin.receita) * 100, { bom: 85, atencao: 60 }) : "neutro"}>
                <div className="mb-5">
                  <AnelProgresso percentual={k.fin.receita ? Math.round((k.fin.recebido / k.fin.receita) * 100) : null} sinal={k.fin.receita ? sinal((k.fin.recebido / k.fin.receita) * 100, { bom: 85, atencao: 60 }) : "neutro"} rotulo="do previsto já recebido" />
                </div>
                <BarrasHorizontais
                  max={Math.max(1, k.fin.receita)}
                  linhas={[
                    { rotulo: "Recebido", valor: k.fin.recebido, texto: money(k.fin.recebido), sinal: "bom" },
                    { rotulo: "A vencer", valor: k.fin.aVencer, texto: money(k.fin.aVencer), sinal: "atencao" },
                    { rotulo: "Vencido", valor: k.fin.vencidoPeriodo, texto: money(k.fin.vencidoPeriodo), sinal: "ruim" },
                  ]}
                />
              </CartaoKpi>
              <CartaoKpi titulo="Receita recebida por mês" valor={money(k.atual.recebido)} meta="Últimos 6 meses (pelo dia do pagamento)">
                <BarrasMensais pontos={k.serie.map((p) => ({ rotulo: rotuloMes(p.mes), valor: p.recebido }))} formatar={reaisCurto} />
              </CartaoKpi>
            </div>
          </Bloco>

          {/* 4. Captação */}
          <Bloco n="03" titulo="Captação e vendas" subtitulo="Quão bem a academia transforma curioso em aluno (últimos 90 dias).">
            <div className="ceo-grade grid gap-4 lg:grid-cols-3">
              <CartaoKpi
                titulo="Comparecimento na experimental"
                valor={pct(k.exp.comparecimento)}
                sinal={sinal(k.exp.comparecimento, METAS.comparecimento)}
                meta={k.exp.fechadas ? `${k.exp.compareceram} de ${k.exp.fechadas} agendados apareceram` : "Sem aulas experimentais fechadas"}
                apoio="Show-up rate. O lembrete 1 h antes ajuda a subir."
              >
                <Velocimetro valor={k.exp.comparecimento} max={100} sinal={sinal(k.exp.comparecimento, METAS.comparecimento)} texto={pct(k.exp.comparecimento)} rotulo="meta: 70% ou mais" />
              </CartaoKpi>
              <CartaoKpi
                titulo="Conversão em matrícula"
                valor={pct(k.exp.conversao)}
                sinal={sinal(k.exp.conversao, METAS.conversao)}
                meta={k.exp.compareceram ? `${k.exp.matricularam} de ${k.exp.compareceram} que treinaram fecharam` : "Sem presença registrada"}
                apoio="Média boa do mercado: 50% a 70%."
              >
                <Velocimetro valor={k.exp.conversao} max={100} sinal={sinal(k.exp.conversao, METAS.conversao)} texto={pct(k.exp.conversao)} rotulo="meta: 50% ou mais" />
              </CartaoKpi>
              <CartaoKpi titulo="Funil" valor={k.exp.fechadas} meta="Agendou → treinou → matriculou">
                <Funil
                  etapas={[
                    { rotulo: "Agendaram e já passou a data", valor: k.exp.fechadas },
                    { rotulo: "Apareceram", valor: k.exp.compareceram },
                    { rotulo: "Matricularam", valor: k.exp.matricularam },
                  ]}
                />
              </CartaoKpi>
            </div>
            <div className="ceo-grade mt-4 grid gap-4 lg:grid-cols-3">
              <CartaoKpi
                titulo="CAC do mês"
                valor={cacMes === null ? "—" : money(cacMes)}
                meta={`Investimento ÷ ${k.atual.novos} alunos novos`}
                apoio="O sistema ainda não guarda gasto com anúncios. Digite o do mês: fica salvo só neste navegador."
              >
                <label className="block text-xs text-muted-foreground">
                  Investimento do mês (R$)
                  <input
                    inputMode="decimal"
                    value={investimento}
                    onChange={(e) => {
                      setInvestimento(e.target.value);
                      guardarNumero("ceo:investimento", e.target.value);
                    }}
                    placeholder="ex.: 900"
                    className="mt-1 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                  />
                </label>
              </CartaoKpi>
              <CartaoKpi
                titulo="LTV ÷ CAC"
                valor={k.ltv !== null && cacMes ? `${(k.ltv / cacMes).toFixed(1).replace(".", ",")}×` : "—"}
                sinal={k.ltv !== null && cacMes ? sinal(k.ltv / cacMes, { bom: 3, atencao: 1.5 }) : "neutro"}
                meta="Meta: 3× ou mais"
                apoio="Cada real investido deveria voltar pelo menos 3 vezes durante a vida do aluno."
              />
              <CartaoKpi
                titulo="Cadastros não finalizados"
                valor={k.cadastros.pendentes}
                sinal={k.cadastros.pendentes === 0 ? "bom" : k.cadastros.maisAntigo !== null && k.cadastros.maisAntigo > 7 ? "ruim" : "atencao"}
                meta={k.cadastros.pendentes ? `${money(k.cadastros.potencial)}/mês parados · o mais antigo há ${k.cadastros.maisAntigo} dias` : "Nenhum cadastro esperando pagamento"}
                apoio={`Matrículas que ainda não pagaram a primeira cobrança (não contam como aluno nem como dívida). Matrículas travadas: ${k.cadastros.travadas}${k.cadastros.travadas ? ` (${money(k.cadastros.mrrTravado)}/mês parados)` : ""}.`}
              />
            </div>
          </Bloco>

          {/* 5. Tatame */}
          <Bloco n="04" titulo="Operação e tatame" subtitulo="Capacidade física e qualidade do serviço (últimas 4 semanas).">
            <div className="ceo-grade grid gap-4 lg:grid-cols-2">
              <CartaoKpi titulo="Ocupação por turma" valor={k.ocupacao.length ? `${k.ocupacao[0]!.ocupacao}%` : "—"} meta="Média de presentes por aula ÷ capacidade do tatame">
                <label className="mb-3 block text-xs text-muted-foreground">
                  Capacidade confortável por aula (alunos)
                  <input
                    inputMode="numeric"
                    value={capacidade}
                    onChange={(e) => {
                      setCapacidade(e.target.value);
                      guardarNumero("ceo:capacidade", e.target.value);
                    }}
                    className="mt-1 w-28 rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground"
                  />
                  <span className="ml-2">Conta de bolso: 3 a 4 m² por dupla.</span>
                </label>
                {k.ocupacao.length === 0 ? (
                  <p className="py-4 text-center text-xs text-muted-foreground">Sem chamadas registradas nas últimas 4 semanas.</p>
                ) : (
                  <BarrasHorizontais
                    max={100}
                    linhas={k.ocupacao.map((t) => ({
                      rotulo: `${t.horario} · ${t.nome}`,
                      valor: t.ocupacao,
                      texto: `${t.media} por aula · ${t.ocupacao}%`,
                      sinal: sinal(t.ocupacao, METAS.ocupacao),
                    }))}
                  />
                )}
              </CartaoKpi>
              <div className="grid gap-4">
                <CartaoKpi titulo="Presença média por dia da semana" valor={dec(Math.max(...k.semana))} meta="Alunos por dia. O dia mais forte e o mais fraco mostram onde ofertar horário ou promoção.">
                  <MapaDaSemana valores={k.semana} />
                </CartaoKpi>
              </div>
            </div>
            <div className="ceo-grade mt-4 grid gap-4 lg:grid-cols-2">
              <CartaoKpi titulo="Base por faixa" valor={k.faixas.reduce((s, f) => s + f.valor, 0)} meta="Alunos ativos">
                <Rosca fatias={k.faixas} />
              </CartaoKpi>
              <CartaoKpi titulo="Base por plano" valor={k.planos.reduce((s, f) => s + f.valor, 0)} meta="Matrículas ativas">
                <Rosca fatias={k.planos} />
              </CartaoKpi>
            </div>
          </Bloco>

          {/* 6. Saúde dos dados */}
          <Bloco n="05" titulo="Saúde dos dados" subtitulo="O painel cruza matrícula, aluno, cobrança e presença. O que não fecha aparece aqui, para a conta ser confiável.">
            {k.alertas.length === 0 ? (
              <p className="rounded-xl border border-success/40 bg-success/10 p-4 text-sm">Tudo fecha: nenhuma inconsistência entre alunos, matrículas, cobranças e presenças. {k.presencas30} presenças nos últimos 30 dias.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2">
                {k.alertas.map((a) => (
                  <li key={a.chave} className="rounded-xl border border-warning/40 bg-warning/10 p-4">
                    <p className="flex items-baseline justify-between gap-3 text-sm font-semibold">
                      <span>{a.titulo}</span>
                      <span className="num">{a.quantidade}</span>
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{a.detalhe}</p>
                  </li>
                ))}
              </ul>
            )}
          </Bloco>

          {/* 7. O que falta */}
          <Bloco n="06" titulo="Ainda não medimos" subtitulo="Indicadores importantes que dependem de dado que o sistema não guarda hoje.">
            <ul className="ceo-grade grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {FALTAM.map((f) => (
                <li key={f.titulo} className="ceo-card p-4" style={{ ["--sinal" as string]: "oklch(1 0 0 / 0.25)" }}>
                  <p className="font-semibold">{f.titulo}</p>
                  <p className="mt-1 text-xs leading-snug text-muted-foreground">{f.texto}</p>
                </li>
              ))}
            </ul>
          </Bloco>
        </div>
        )}
      </div>
    </AppShell>
  );
}

const FALTAM = [
  { titulo: "NPS (satisfação)", texto: "Pergunta de 0 a 10 por WhatsApp a cada 90 dias. Dá para enviar pelo mesmo sistema de avisos e guardar a nota." },
  { titulo: "Motivo do cancelamento", texto: "Hoje só sabemos que o aluno saiu. Um campo obrigatório no cancelamento mostra se o problema é preço, horário, lesão ou professor." },
  { titulo: "Gasto com marketing", texto: "Sem o gasto lançado no sistema, o CAC depende do número digitado aqui. Uma tabela de investimentos por mês resolve." },
  { titulo: "Indicações", texto: "Quanto do crescimento vem de aluno que trouxe amigo. É o canal mais barato; vale um programa de indicação com prêmio." },
  { titulo: "Receita de loja e produtos por aluno", texto: "Ticket total = mensalidade + loja + eventos. Dá para somar os pedidos pagos da Loja da academia ao ticket." },
  { titulo: "Tempo até a primeira graduação", texto: "Aluno que ganha a primeira faixa dentro do prazo esperado cancela bem menos. O histórico de graduação já existe; falta o cálculo." },
];

function Bloco({ n, titulo, subtitulo, children }: { n: string; titulo: string; subtitulo: string; children: React.ReactNode }) {
  return (
    <section>
      <div className="ceo-secao">
        <span className="num text-xs tracking-[0.2em] text-muted-foreground" style={{ color: "var(--ceo-ouro)" }}>
          {n}
        </span>
        <div>
          <h2 className="text-[clamp(1.5rem,3vw,2rem)] leading-none tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {titulo}
          </h2>
          <p className="mt-1.5 text-xs text-muted-foreground">{subtitulo}</p>
        </div>
      </div>
      {children}
    </section>
  );
}
