import { Link } from "@tanstack/react-router";
import { Award, CalendarCheck, Flame, Gift, Medal, Target, Trophy, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { BELT_SWATCH, beltLabel, GRAU_MAXIMO, type Belt } from "@/lib/checkmat";
import { SECOES_FUTURAS } from "@/lib/checkmat-quest";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import { CartaoDeGraduacao } from "./CartaoDeGraduacao";
import { ColecaoDeMedalhas } from "./ColecaoDeMedalhas";
import { SecaoRecompensas } from "./SecaoRecompensas";
import { FrenzyPersonalizado } from "./FrenzyPersonalizado";
import { PersonalizarFrenzy } from "./PersonalizarFrenzy";
import { vestidoDe } from "./visual-do-aluno";
import { ComemoracaoDeGrau } from "./ComemoracaoDeGrau";
import { ComemoracaoDeMedalha } from "./ComemoracaoDeMedalha";
import { ContadorAnimado } from "./ContadorAnimado";
import { DesafioDoDia } from "./DesafioDoDia";
import { ExtratoDeGas, FeedbackDeGas } from "./ExtratoDeGas";

const LARANJA = "#FF7A00";

function Numero({ icone, rotulo, children, destaque }: { icone: ReactNode; rotulo: string; children: ReactNode; destaque?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl border bg-card/80 p-3 ${destaque ? "border-[#FF7A00]/60" : "border-border"}`}>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span aria-hidden>{icone}</span>
        <span className="truncate">{rotulo}</span>
      </div>
      <p className="num mt-1 font-display text-2xl leading-none">{children}</p>
    </div>
  );
}

const ICONE_SECAO = { missoes: Target, conquistas: Medal, recompensas: Gift } as const;

/** Tela principal de UM aluno no Checkmat Quest (leitura): personagem, faixa, nível, GÁS, sequência, presenças, ranking e graduação. */
export function PainelDoJogador({ aluno, mostrarNome }: { aluno: QuestDoAluno; mostrarNome: boolean }) {
  const kids = aluno.tipo === "kids";
  const pct = Math.round(aluno.nivel.progresso * 100);
  const faltam = aluno.nivel.paraProximo - aluno.nivel.noNivel;

  return (
    <div className="space-y-5">
      <FeedbackDeGas key={aluno.studentId} aluno={aluno} />
      <ComemoracaoDeGrau key={`grau-${aluno.studentId}`} aluno={aluno} />
      <ComemoracaoDeMedalha key={`medalha-${aluno.studentId}`} aluno={aluno} />
      <section className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-b from-card to-background">
        <div aria-hidden className="quest-halo pointer-events-none absolute inset-x-0 top-0 h-2/3" style={{ background: `radial-gradient(60% 70% at 50% 30%, ${LARANJA}33, transparent 70%)` }} />
        <div className="relative grid items-center gap-4 p-4 sm:grid-cols-[minmax(0,15rem)_1fr] sm:p-6">
          <div className="mx-auto w-44 sm:w-full">
            <FrenzyPersonalizado
              faixa={aluno.faixa as Belt}
              grau={aluno.grau}
              itens={vestidoDe(aluno.recompensas)}
              className="quest-frenzy w-full drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)]"
            />
            <PersonalizarFrenzy aluno={aluno} />
          </div>

          <div className="min-w-0 space-y-4">
            <div>
              {mostrarNome && <p className="eyebrow text-muted-foreground">{aluno.nome}</p>}
              <p className="font-display text-2xl sm:text-3xl">{kids ? "Bora treinar, campeão!" : "Sua jornada na Progressive"}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {kids ? "Cada aula faz o Frenzy crescer com você." : "Frenzy acompanha a sua evolução, aula a aula."}
              </p>
            </div>

            <div>
              <div className="flex items-end justify-between gap-3">
                <p className="font-display text-xl">
                  Nível <ContadorAnimado valor={aluno.nivel.nivel} />
                </p>
                <p className="num text-xs text-muted-foreground">
                  {aluno.nivel.noNivel}/{aluno.nivel.paraProximo} GÁS
                </p>
              </div>
              <div
                role="progressbar"
                aria-label="Progresso para o próximo nível"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                className="mt-1.5 h-3 overflow-hidden rounded-full bg-muted"
              >
                <div className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none" style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${LARANJA}, #FFB366)` }} />
              </div>
              <p className="mt-1.5 text-xs text-muted-foreground">
                Faltam <strong className="text-foreground">{faltam}</strong> GÁS para o nível {aluno.nivel.nivel + 1}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background/70 px-3 py-1.5 text-sm">
                <span aria-hidden className="h-3 w-10 rounded-sm border border-black/30" style={{ background: BELT_SWATCH[aluno.faixa as Belt] ?? "transparent" }} />
                {beltLabel(aluno.faixa as Belt)}
              </span>
              <span className="flex items-center gap-1" aria-label={`${aluno.grau} de ${GRAU_MAXIMO} graus`}>
                {Array.from({ length: GRAU_MAXIMO }, (_, i) => (
                  <span key={i} aria-hidden className={`h-4 w-1.5 rounded-sm ${i < aluno.grau ? "bg-foreground" : "bg-muted"}`} />
                ))}
                <span className="ml-1 text-xs text-muted-foreground">{aluno.grau === 0 ? "sem graus" : `${aluno.grau}º grau`}</span>
              </span>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Numero destaque icone={<Zap className="h-3.5 w-3.5" style={{ color: LARANJA }} />} rotulo="Saldo de GÁS">
          <ContadorAnimado valor={aluno.gas} />
        </Numero>
        <Numero icone={<Flame className="h-3.5 w-3.5 text-orange-400" />} rotulo="Sequência">
          {aluno.sequenciaSemanas} <span className="text-sm font-sans text-muted-foreground">{aluno.sequenciaSemanas === 1 ? "semana" : "semanas"}</span>
        </Numero>
        <Numero icone={<CalendarCheck className="h-3.5 w-3.5" />} rotulo="Presenças no mês">
          {aluno.presencasNoMes}
        </Numero>
        <Numero icone={<Award className="h-3.5 w-3.5" />} rotulo="Presenças no total">
          {aluno.presencas}
        </Numero>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">Cada presença confirmada na academia vale 10 GÁS. Duas aulas no mesmo dia contam como uma presença.</p>

      {aluno.desafio && <DesafioDoDia key={aluno.desafio.id} desafio={aluno.desafio} />}

      <ExtratoDeGas aluno={aluno} />

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-xl border border-border bg-card p-4 sm:col-span-2">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-400" aria-hidden />
            <h2 className="font-display text-lg">Ranking</h2>
          </div>
          {kids ? (
            <p className="mt-2 text-sm text-muted-foreground">O ranking Kids chega em breve. Por enquanto, junte GÁS e suba de nível!</p>
          ) : aluno.ranking?.participa ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Liga <strong className="text-foreground">{aluno.ranking.liga}</strong>, {aluno.ranking.posicao}º lugar no mês, com <span className="num">{aluno.ranking.trofeus}</span> troféus.
            </p>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">Você ainda não está no ranking dos adultos. Entre no jogo e compare sua constância com a turma.</p>
          )}
          {!kids && (
            <Link to="/ranking" className="mt-3 inline-block text-sm font-semibold underline underline-offset-4">
              Abrir ranking
            </Link>
          )}
        </section>

        <CartaoDeGraduacao aluno={aluno} />
      </div>

      <ColecaoDeMedalhas aluno={aluno} />

      <SecaoRecompensas aluno={aluno} />

      <div className="grid gap-3 sm:grid-cols-3">
        {SECOES_FUTURAS.filter((s) => (s.id !== "conquistas" || !aluno.medalhas || aluno.medalhas.total === 0) && (s.id !== "recompensas" || !aluno.recompensas)).map((s) => {
          const Icone = ICONE_SECAO[s.id];
          return (
            <section key={s.id} className="rounded-xl border border-dashed border-border bg-card/50 p-4">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Icone className="h-4 w-4" aria-hidden />
                <h2 className="font-display text-lg text-foreground">{s.titulo}</h2>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">Em breve no Checkmat Quest.</p>
            </section>
          );
        })}
      </div>
    </div>
  );
}
