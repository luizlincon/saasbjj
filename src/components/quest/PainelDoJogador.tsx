import { Award, CalendarCheck, Flame, Gift, Medal, Target, Zap } from "lucide-react";
import { MotionConfig, motion, useReducedMotion } from "motion/react";
import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { BELT_SWATCH, beltLabel, GRAU_MAXIMO, type Belt } from "@/lib/checkmat";
import { SECOES_FUTURAS } from "@/lib/checkmat-quest";
import type { QuestDoAluno } from "@/services/checkmat-quest.server";
import type { ParametrosDoQuest } from "@/lib/quest-parametros";
import { CartaoDeGraduacao } from "./CartaoDeGraduacao";
import { MinhaEvolucao } from "./MinhaEvolucao";
import { PainelDeRanking } from "./PainelDeRanking";
import { ColecaoDeMedalhas } from "./ColecaoDeMedalhas";
import { SecaoRecompensas } from "./SecaoRecompensas";
import { FrenzyPersonalizado } from "./FrenzyPersonalizado";
import { Moeda3DLazy } from "./Moeda3DLazy";
import { CamadaDeEfeitos } from "./CamadaDeEfeitos";
import { useMotorDoQuest } from "./MotorDoQuest";
import { FrenzyModelo3DLazy } from "./FrenzyModelo3DLazy";
import { vestidoDe } from "./visual-do-aluno";
import { ComemoracaoDeGrau } from "./ComemoracaoDeGrau";
import { ComemoracaoDeMedalha } from "./ComemoracaoDeMedalha";
import { ContadorAnimado } from "./ContadorAnimado";
import { DesafioDoDia } from "./DesafioDoDia";
import { ExtratoDeGas, FeedbackDeGas } from "./ExtratoDeGas";
import { texto } from "@/lib/quest-textos";

/** A tela Personalizar (e a arte de todos os itens) só baixa quando faz falta; a pré-carga abaixo a deixa pronta logo depois da página abrir. */
const carregarPersonalizar = () => import("./PersonalizarFrenzy");
const PersonalizarFrenzy = lazy(() => carregarPersonalizar().then((m) => ({ default: m.PersonalizarFrenzy })));

const LARANJA = "#B99A5B";

function Numero({ icone, rotulo, children, destaque }: { icone: ReactNode; rotulo: string; children: ReactNode; destaque?: boolean }) {
  return (
    <div className={`min-w-0 rounded-xl border bg-card/80 p-3 ${destaque ? "border-[#B99A5B]/60" : "border-border"}`}>
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span aria-hidden>{icone}</span>
        <span className="truncate">{rotulo}</span>
      </div>
      <p className="num mt-1 font-display text-2xl leading-none">{children}</p>
    </div>
  );
}

const ICONE_SECAO = { missoes: Target, conquistas: Medal, recompensas: Gift } as const;

/** Tela principal de UM aluno no FlowFight Quest (leitura): personagem, faixa, nível, GÁS, sequência, presenças, ranking e graduação. */
export function PainelDoJogador({ aluno, mostrarNome, parametros }: { aluno: QuestDoAluno; mostrarNome: boolean; parametros?: ParametrosDoQuest | undefined }) {
  const gasPorPresenca = parametros?.gasPorPresenca ?? 10;
  useEffect(() => {
    const t = window.setTimeout(() => void carregarPersonalizar(), 1200);
    return () => window.clearTimeout(t);
  }, []);
  const kids = aluno.tipo === "kids";
  const pct = Math.round(aluno.nivel.progresso * 100);
  const faltam = aluno.nivel.paraProximo - aluno.nivel.noNivel;
  const quieto = useReducedMotion();
  const { efeito, perfil } = useMotorDoQuest(aluno);

  return (
    <MotionConfig reducedMotion="user">
    <div className="quest-painel space-y-5">
      <CamadaDeEfeitos efeito={efeito} />
      <FeedbackDeGas key={aluno.studentId} aluno={aluno} />
      <ComemoracaoDeGrau key={`grau-${aluno.studentId}`} aluno={aluno} />
      <ComemoracaoDeMedalha key={`medalha-${aluno.studentId}`} aluno={aluno} />
      <section className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-b from-card to-background">
        <div aria-hidden className="quest-halo pointer-events-none absolute inset-x-0 top-0 h-2/3" style={{ background: `radial-gradient(60% 70% at 50% 30%, ${LARANJA}33, transparent 70%)` }} />
        <Moeda3DLazy className="pointer-events-none absolute right-3 top-3 z-10 h-16 w-16 sm:h-20 sm:w-20" />
        <div className="relative grid items-center gap-4 p-4 sm:grid-cols-[minmax(0,15rem)_1fr] sm:p-6">
          <div className="relative mx-auto w-44 sm:w-full">
            {perfil?.aura && <div aria-hidden className="quest-aura pointer-events-none absolute -inset-6 -z-0 rounded-full" />}
            <div className={`relative ${perfil?.reacao ? `quest-reacao-${perfil.reacao}` : ""}`}>
            <FrenzyModelo3DLazy
              faixa={aluno.faixa as Belt}
              fallback={
                <FrenzyPersonalizado
                  faixa={aluno.faixa as Belt}
                  grau={aluno.grau}
                  itens={vestidoDe(aluno.recompensas)}
                  className="quest-frenzy w-full drop-shadow-[0_18px_28px_rgba(0,0,0,0.55)]"
                />
              }
            />
            </div>
            <Suspense fallback={null}>
              <PersonalizarFrenzy aluno={aluno} />
            </Suspense>
          </div>

          <div className="min-w-0 space-y-4">
            <div>
              {mostrarNome && <p className="eyebrow text-muted-foreground">{aluno.nome}</p>}
              <p className="font-display text-2xl sm:text-3xl">{texto("painelTitulo", aluno.tipo)}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {texto("painelSubtitulo", aluno.tipo)}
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
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: `linear-gradient(90deg, ${LARANJA}, #D8C08E)` }}
                  initial={quieto ? false : { width: "0%" }}
                  animate={{ width: `${pct}%` }}
                  transition={quieto ? { duration: 0 } : { type: "spring", stiffness: 70, damping: 18, delay: 0.25 }}
                />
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
      <p className="-mt-2 text-xs text-muted-foreground">Cada presença confirmada na academia vale {gasPorPresenca} GÁS. Duas aulas no mesmo dia contam como uma presença.</p>

      {aluno.desafio && <DesafioDoDia key={aluno.desafio.id} desafio={aluno.desafio} />}

      <ExtratoDeGas aluno={aluno} gasPorPresenca={gasPorPresenca} />

      <div className="grid gap-3 sm:grid-cols-2">
        <PainelDeRanking aluno={aluno} />
        <MinhaEvolucao aluno={aluno} />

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
              <p className="mt-2 text-sm text-muted-foreground">Em breve no FlowFight Quest.</p>
            </section>
          );
        })}
      </div>
    </div>
    </MotionConfig>
  );
}
