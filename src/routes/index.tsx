import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Aparece } from "@/components/landing/Aparece";
import { Calculadora } from "@/components/landing/Calculadora";
import { SecaoFlowQuest } from "@/components/landing/SecaoFlowQuest";
import { PainelAnimado } from "@/components/landing/PainelAnimado";
import { SeuTetoCalculadora } from "@/components/SeuTetoCalculadora";
import { useContagem } from "@/components/landing/useContagem";
import { brl } from "@/lib/saas-painel";
import { TRIAL_DIAS_PADRAO } from "@/lib/academia-cadastro";
import { planosPublicosFn, type PlanoPublico } from "@/services/saas-planos-publicos.functions";

/** Página inicial do FlowFight Academy: o SaaS de gestão para donos de academias de lutas. */
export const Route = createFileRoute("/")({
  loader: () => planosPublicosFn(),
  head: () => ({
    meta: [
      { title: "FlowFight Academy — Pare de cobrar aluno no WhatsApp" },
      { name: "description", content: "O sistema que cobra a mensalidade por Pix, boleto e cartão, registra a presença na porta por reconhecimento facial e avisa quando o aluno some. Teste grátis por 14 dias, sem cartão." },
    ],
  }),
  component: Inicio,
});

const CTA = "/criar-academia";
const TESTE = `Testar grátis por ${TRIAL_DIAS_PADRAO} dias`;
/** CTA principal em Laranja Grau: é o botão que o olho encontra primeiro. */
const CTA_CLASSE = "bg-[#FF7A1A] text-white shadow-[0_14px_30px_-12px_rgba(255,122,26,0.8)] hover:bg-[#F56A08]";

const DORES = [
  { dor: "Fim do mês e você não sabe quem pagou", cura: "Cada mensalidade sai por Pix, boleto ou cartão e é baixada sozinha quando o dinheiro cai. Você abre o painel e vê quem pagou, quem vence e quem atrasou." },
  { dor: "Você virou cobrador de aluno", cura: "O sistema lembra o aluno por WhatsApp e e-mail antes e depois do vencimento. A conversa chata deixa de ser sua." },
  { dor: "O aluno sumiu e ninguém percebeu", cura: "Uma semana sem treinar vira aviso para a equipe, enquanto ainda dá tempo de chamar o aluno de volta antes de ele cancelar." },
  { dor: "Chamada no papel e planilha no celular", cura: "A câmera da recepção reconhece o aluno na porta e marca a presença na turma certa. O professor só olha a lista." },
] as const;

const FUNCIONALIDADES = [
  {
    titulo: "A mensalidade se cobra sozinha",
    texto: "O aluno escolhe Pix, boleto, cartão ou Pix Automático na matrícula. O sistema gera cada cobrança no vencimento, avisa quem atrasa e dá a baixa quando o pagamento entra.",
    itens: ["Pix, boleto, cartão e Pix Automático", "Lembretes por WhatsApp e e-mail", "Cupons de desconto e baixa manual"],
    quadro: "cobranca",
  },
  {
    titulo: "A presença se registra na porta",
    texto: "O aluno chega, a câmera reconhece e a presença cai na turma certa. Sem lista, sem fila, sem professor perguntando nome. Funciona com o consentimento do aluno, como manda a LGPD.",
    itens: ["Reconhecimento facial com consentimento", "Check-in por geolocalização", "Alerta quando o aluno passa uma semana sem aparecer"],
    quadro: "presenca",
  },
  {
    titulo: "A graduação sai do caderno",
    texto: "Cada faixa tem o seu ciclo de graus. O sistema mostra quem está pronto para avaliação, o professor confirma e o histórico fica guardado, com comemoração e aviso para o aluno e a família.",
    itens: ["Regras de faixa e grau da sua academia", "Graduação em massa com um clique", "Histórico completo de cada aluno"],
    quadro: "graduacao",
  },
] as const;

const COMECO = [
  { t: "Crie a conta da academia", d: `Nome, endereço e pronto: você já entra no painel com ${TRIAL_DIAS_PADRAO} dias de teste.` },
  { t: "Siga o passo a passo na tela", d: "Planos de mensalidade, a primeira turma e a conta de recebimento, cada um com o botão que leva à tela certa." },
  { t: "Matricule o primeiro aluno", d: "A cobrança já nasce programada e o aluno recebe o aviso de boas-vindas no WhatsApp." },
] as const;

const PERGUNTAS = [
  { p: "Preciso de cartão de crédito para testar?", r: `Não. Você cria a academia, cadastra turmas e alunos e usa por ${TRIAL_DIAS_PADRAO} dias. Só escolhe um plano se quiser continuar.` },
  { p: "Como o dinheiro das mensalidades chega para mim?", r: "Cada academia tem a própria conta no Asaas. Pix, boleto e cartão dos seus alunos caem direto nela, e o FlowFight só cobra a mensalidade do sistema." },
  { p: "Serve para qual modalidade?", r: "Jiu-Jitsu, judô, muay thai, boxe, MMA e qualquer arte marcial com graduação por faixas. A parte financeira e de presença funciona para qualquer academia." },
  { p: "E se eu passar do limite de alunos do plano?", r: "O sistema avisa e bloqueia só novos cadastros. Quem já está matriculado continua normal, e você troca de plano quando quiser." },
  { p: "O que acontece se eu parar de pagar?", r: "A conta fica em modo somente leitura. Seus dados continuam guardados e voltam ao normal assim que a assinatura for regularizada." },
  { p: "O que é o Seu Teto?", r: "É a calculadora do dono: pelo tamanho do tatame, seus alunos de hoje e a mensalidade, ela mostra quantos alunos cabem, quanto você fatura lotado e se o próximo passo é encher, subir o ticket ou abrir horário. Dentro do sistema ela já usa os seus números reais." },
  { p: "Os dados dos meus alunos ficam misturados com os de outras academias?", r: "Não. Cada academia só enxerga os próprios dados, e as imagens do reconhecimento facial só são usadas com o consentimento do aluno." },
];

function Janela({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl bg-background shadow-[0_30px_80px_-30px_rgba(0,0,0,0.35)]" data-ui>
      <div className="flex items-center gap-2 bg-sidebar px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-[#FF7A1A]" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
        <span className="ml-3 text-xs font-semibold text-white/80">{titulo}</span>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}

function Linha({ esquerda, apoio, pill, tom, atraso = 0 }: { esquerda: string; apoio: string; pill: string; tom: "success" | "warning" | "danger" | "muted" | "gold"; atraso?: number }) {
  return (
    <Aparece como="li" atraso={atraso} className="flex items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{esquerda}</p>
        <p className="truncate text-xs text-muted-foreground">{apoio}</p>
      </div>
      <StatusPill tone={tom}>{pill}</StatusPill>
    </Aparece>
  );
}

function QuadroDaFuncionalidade({ tipo }: { tipo: (typeof FUNCIONALIDADES)[number]["quadro"] }) {
  if (tipo === "cobranca")
    return (
      <Janela titulo="Financeiro · Mensalidades">
        <ul className="space-y-2">
          <Linha esquerda="Marina Souza" apoio="Pix · vence dia 10" pill="Pago" tom="success" />
          <Linha esquerda="Carlos Lima" apoio="Boleto · vence dia 12" pill="A vencer" tom="gold" atraso={120} />
          <Linha esquerda="Bruno Alves" apoio="Cartão · recorrente" pill="Pago" tom="success" atraso={240} />
          <Linha esquerda="Paula Reis" apoio="Pix · venceu dia 5" pill="Em atraso" tom="warning" atraso={360} />
        </ul>
        <Aparece atraso={600} className="mt-4 rounded-lg bg-primary/10 px-3 py-2 text-xs font-medium">Lembrete de WhatsApp enviado para Paula Reis hoje às 09h.</Aparece>
      </Janela>
    );
  if (tipo === "presenca")
    return (
      <Janela titulo="Terminal · Recepção">
        <Aparece className="rounded-lg bg-surface p-5 text-center">
          <p className="text-xs text-muted-foreground">Presença registrada</p>
          <p className="mt-1 font-display text-2xl font-extrabold">Marina Souza</p>
          <p className="mt-1 text-sm text-muted-foreground">Jiu-Jitsu Adulto · 19h</p>
        </Aparece>
        <ul className="mt-3 space-y-2">
          <Linha esquerda="Carlos Lima" apoio="19h02" pill="Presente" tom="success" atraso={200} />
          <Linha esquerda="Bruno Alves" apoio="19h05" pill="Procure o professor" tom="warning" atraso={400} />
        </ul>
      </Janela>
    );
  return (
    <Janela titulo="Graduação · Prontos para avaliar">
      <ul className="space-y-2">
        <Linha esquerda="Marina Souza" apoio="Faixa azul · 3 graus" pill="Pronta para o 4º grau" tom="success" />
        <Linha esquerda="Carlos Lima" apoio="Faixa branca · 4 graus" pill="Avaliação de faixa" tom="gold" atraso={150} />
        <Linha esquerda="Bruno Alves" apoio="Faixa roxa · 1 grau" pill="Faltam 41 dias" tom="muted" atraso={300} />
      </ul>
      <button type="button" className="mt-4 h-10 w-full rounded-md bg-primary text-sm font-bold text-primary-foreground transition-transform hover:-translate-y-0.5 active:translate-y-0">
        Confirmar graduações selecionadas
      </button>
    </Janela>
  );
}

function CartaoDePlano({ plano, destaque }: { plano: PlanoPublico; destaque: boolean }) {
  return (
    <div className={destaque ? "flex h-full flex-col rounded-2xl bg-[#0E3A5D] p-8 text-white transition-transform duration-300 hover:-translate-y-1" : "flex h-full flex-col rounded-2xl bg-surface p-8 transition-transform duration-300 hover:-translate-y-1"}>
      <h3 className="font-display text-2xl font-extrabold">{plano.nome}</h3>
      <p className="tabular-nums mt-5 text-4xl font-extrabold tracking-tight">
        {plano.precoCentavos === 0 ? "Grátis" : brl(plano.precoCentavos)}
        {plano.precoCentavos > 0 && <span className={destaque ? "text-base font-medium text-white/70" : "text-base font-medium text-muted-foreground"}> /mês</span>}
      </p>
      <p className={destaque ? "mt-3 text-white/80" : "mt-3 text-muted-foreground"}>{plano.limiteAlunos ? `Até ${plano.limiteAlunos} alunos ativos` : "Alunos ilimitados"}</p>
      {plano.precoCentavos > 0 && plano.limiteAlunos ? (
        <p className={destaque ? "mt-1 text-sm font-bold text-[#FF9A4D]" : "mt-1 text-sm font-bold text-[#B45309]"}>
          Com o plano cheio, menos de {brl(Math.ceil(plano.precoCentavos / plano.limiteAlunos))} por aluno
        </p>
      ) : null}
      <ul className="mt-6 flex-1 space-y-2 text-sm">
        <li>Cobrança por Pix, boleto e cartão</li>
        <li>Presença por reconhecimento facial</li>
        <li>Graduação, loja e cupons</li>
        <li>WhatsApp e e-mail automáticos</li>
      </ul>
      <Button asChild size="lg" variant={destaque ? "default" : "outline"} className={`mt-8 h-12 font-bold ${destaque ? CTA_CLASSE : ""}`}>
        <Link to={CTA}>{plano.precoCentavos === 0 ? "Começar grátis" : TESTE}</Link>
      </Button>
    </div>
  );
}

function FluxoDoDinheiro() {
  return (
    <div className="flex items-center gap-3 sm:gap-5" aria-label="Aluno paga, o dinheiro cai na conta da academia">
      <div className="rounded-xl bg-background px-4 py-4 text-center sm:px-6">
        <p className="text-xs text-muted-foreground">Aluno paga</p>
        <p className="tabular-nums font-display text-xl font-extrabold">R$ 150</p>
      </div>
      <div className="relative h-1.5 flex-1 rounded-full bg-primary/20" style={{ ["--fluxo-ate" as string]: "min(30vw, 220px)" }}>
        <span aria-hidden className="fluxo-ponto absolute -top-1.5 left-0 h-4 w-4 rounded-full bg-primary" />
      </div>
      <div className="rounded-xl bg-foreground px-4 py-4 text-center text-background sm:px-6">
        <p className="text-xs text-background/70">Conta da sua academia</p>
        <p className="tabular-nums font-display text-xl font-extrabold">R$ 150</p>
      </div>
    </div>
  );
}

function Numero({ alvo, sufixo = "" }: { alvo: number; sufixo?: string }) {
  const { ref, valor } = useContagem(alvo);
  return <span ref={ref as never} className="tabular-nums">{valor}{sufixo}</span>;
}

function BarraFixaNoCelular() {
  const [visivel, setVisivel] = useState(false);
  useEffect(() => {
    const aoRolar = () => setVisivel(window.scrollY > 640);
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, []);
  return (
    <div aria-hidden={!visivel} className={`fixed inset-x-0 bottom-0 z-50 bg-background/95 p-3 transition-transform duration-300 md:hidden ${visivel ? "translate-y-0" : "translate-y-full"}`}>
      <Button asChild size="lg" className={`h-12 w-full text-base font-bold ${CTA_CLASSE}`} tabIndex={visivel ? 0 : -1}>
        <Link to={CTA}>{TESTE}</Link>
      </Button>
    </div>
  );
}

function Inicio() {
  const planos = Route.useLoaderData();
  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="sticky top-0 z-40 bg-background/95">
        <div className="mx-auto flex h-20 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link to="/" aria-label="FlowFight Academy"><Logo /></Link>
          <nav className="hidden items-center gap-8 text-sm font-medium md:flex" aria-label="Principal">
            <a href="#problemas" className="hover:text-primary">Por que</a>
            <a href="#seu-teto" className="hover:text-primary">Seu Teto</a>
            <a href="#funcionalidades" className="hover:text-primary">Funcionalidades</a>
            <a href="#planos" className="hover:text-primary">Planos</a>
            <a href="#perguntas" className="hover:text-primary">Perguntas</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link to="/auth" className="text-sm font-semibold hover:text-primary">Entrar</Link>
            <Button asChild className={`h-11 px-4 font-bold transition-transform hover:-translate-y-0.5 sm:px-5 ${CTA_CLASSE}`}>
              <Link to={CTA}>Teste grátis</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <div aria-hidden className="h-3.5 border-b-[3px] border-[#1C1410]" style={{ background: "repeating-linear-gradient(90deg,#0E3A5D 0 52px,#FDFBF7 52px 56px)" }} />
        <section className="mx-auto grid max-w-6xl items-center gap-14 px-6 pb-28 pt-10 md:pb-36 md:pt-20 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-[#EAE2D6] bg-white px-4 py-1.5 text-xs font-extrabold uppercase tracking-[0.12em] text-[#6B3A1F]">
              <span aria-hidden className="h-2 w-2 rounded-full bg-[#FF7A1A]" />
              Feito por quem vive o tatame
            </p>
            <h1 className="mt-5 font-display text-[clamp(2.25rem,8.5vw,4.75rem)] font-extrabold leading-[0.98] tracking-tight text-balance text-[#0E3A5D]">Pare de cobrar aluno <span className="text-[#FF7A1A]">no WhatsApp.</span></h1>
            <p className="mt-6 max-w-xl text-fluid-lg leading-relaxed text-muted-foreground">
              O FlowFight cobra a mensalidade, registra a presença na porta e avisa quando o aluno some. Você cuida do tatame.
            </p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className={`h-14 px-8 text-base font-bold transition-transform hover:-translate-y-0.5 ${CTA_CLASSE}`}>
                <Link to={CTA}>{TESTE}</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-14 px-8 text-base font-bold">
                <a href="#calculadora">Calcular o que perco</a>
              </Button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Sem cartão de crédito. O passo a passo na tela leva você até o primeiro aluno.</p>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-semibold text-[#0E3A5D]">
              {["Pix, boleto e cartão automáticos", "Presença na porta", "Dinheiro direto na sua conta"].map((t) => (
                <li key={t} className="flex items-center gap-2">
                  <span aria-hidden className="grid h-5 w-5 place-items-center rounded-full bg-[#FF7A1A] text-[11px] font-black text-white">✓</span>
                  {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="flutuar-leve pb-6">
            <PainelAnimado />
          </div>
        </section>

        <section id="problemas" className="bg-surface py-24 md:py-32">
          <div className="mx-auto max-w-6xl px-6">
            <Aparece>
              <h2 className="max-w-3xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Todo dono de academia conhece essa rotina</h2>
            </Aparece>
            <ul className="mt-16 space-y-14">
              {DORES.map((d) => (
                <Aparece como="li" key={d.dor} className="grid gap-4 md:grid-cols-[1fr_1fr] md:gap-16">
                  <h3 className="font-display text-fluid-xl font-extrabold leading-tight tracking-tight text-balance">{d.dor}</h3>
                  <p className="text-fluid-base leading-relaxed text-muted-foreground">{d.cura}</p>
                </Aparece>
              ))}
            </ul>
          </div>
        </section>


        <section id="calculadora" className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <Aparece>
            <h2 className="max-w-3xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Quanto o atraso custa para a sua academia?</h2>
            <p className="mt-5 max-w-xl text-fluid-base text-muted-foreground">Mexa nos controles com os números da sua academia.</p>
          </Aparece>
          <Aparece atraso={120} className="mt-14">
            <Calculadora />
          </Aparece>
        </section>

        <section id="seu-teto" className="mx-auto max-w-6xl scroll-mt-24 px-6 pb-24 md:pb-32">
          <div className="grid items-center gap-12 lg:grid-cols-[1fr_1.05fr] lg:gap-16">
            <Aparece>
              <p className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#6B3A1F]">Seu Teto</p>
              <h2 className="mt-3 font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance text-[#0E3A5D]">
                Quanto o seu tatame pode faturar <span className="text-[#FF7A1A]">lotado?</span>
              </h2>
              <p className="mt-5 max-w-xl text-fluid-base leading-relaxed text-muted-foreground">
                Informe o tamanho do tatame, quantos alunos você tem e a mensalidade. O FlowFight mostra quantos cabem,
                quanto você fatura lotado e qual é o próximo passo: encher, subir o ticket ou abrir horário.
              </p>
              <p className="mt-4 max-w-xl text-fluid-base leading-relaxed text-muted-foreground">
                Dentro do sistema, essa conta já nasce com os seus alunos e a sua mensalidade reais — e vira a meta da sua academia.
              </p>
              <Button asChild size="lg" className={`mt-8 h-14 px-8 text-base font-bold transition-transform hover:-translate-y-0.5 ${CTA_CLASSE}`}>
                <Link to={CTA}>{TESTE}</Link>
              </Button>
            </Aparece>
            <Aparece atraso={150}>
              <SeuTetoCalculadora />
            </Aparece>
          </div>
        </section>

        <section id="funcionalidades" className="bg-surface py-24 md:py-32">
          <div className="mx-auto max-w-6xl px-6">
            <Aparece>
              <h2 className="max-w-2xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Do primeiro treino ao pagamento do mês</h2>
            </Aparece>
            <div className="mt-20 space-y-28">
              {FUNCIONALIDADES.map((f, i) => (
                <article key={f.titulo} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                  <Aparece className={i % 2 === 1 ? "lg:order-2" : ""}>
                    <h3 className="font-display text-fluid-2xl font-extrabold leading-[1.05] tracking-tight text-balance">{f.titulo}</h3>
                    <p className="mt-5 text-fluid-base leading-relaxed text-muted-foreground">{f.texto}</p>
                    <ul className="mt-6 space-y-2 text-fluid-sm font-medium">
                      {f.itens.map((t) => (
                        <li key={t} className="flex gap-3">
                          <span aria-hidden className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" />
                          {t}
                        </li>
                      ))}
                    </ul>
                  </Aparece>
                  <Aparece atraso={150} className={i % 2 === 1 ? "lg:order-1" : ""}>
                    <QuadroDaFuncionalidade tipo={f.quadro} />
                  </Aparece>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <Aparece>
            <h2 className="max-w-3xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance text-[#0E3A5D]">
              Tudo que a academia precisa, <span className="text-[#FF7A1A]">num sistema só</span>
            </h2>
          </Aparece>
          <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Matrícula online", "O aluno se matricula pelo link, escolhe o plano e a primeira cobrança já nasce programada."],
              ["Loja da academia", "Kimono, rash guard e acessórios vendidos no mesmo sistema, com o pagamento caindo na sua conta."],
              ["Inadimplência sob controle", "Quem atrasou, há quantos dias e quanto soma: você enxerga sem abrir conversa por conversa."],
              ["Aviso antes do cancelamento", "Aluno sumiu da aula? A equipe é avisada enquanto ainda dá tempo de chamar de volta."],
              ["Turmas e horários", "Grade de aulas, professores e experimentais organizados, sem caderno na recepção."],
              ["Seu Teto", "A meta em alunos e em dinheiro, calculada pelo tamanho do seu tatame, na tela do dono, na aba Seu Teto."],
            ].map(([t, d], i) => (
              <Aparece como="li" key={t} atraso={i * 80} className="rounded-2xl border border-[#EAE2D6] bg-white p-6">
                <span aria-hidden className="block h-1.5 w-10 rounded-full bg-[#FF7A1A]" />
                <h3 className="mt-4 font-display text-fluid-lg font-extrabold tracking-tight text-[#0E3A5D]">{t}</h3>
                <p className="mt-2 leading-relaxed text-muted-foreground">{d}</p>
              </Aparece>
            ))}
          </ul>

          <Aparece className="mt-16 overflow-hidden rounded-3xl border border-[#EAE2D6] bg-white">
            <div className="grid md:grid-cols-2">
              <div className="p-8">
                <h3 className="font-display text-fluid-xl font-extrabold text-[#6B3A1F]">Do jeito que é hoje</h3>
                <ul className="mt-5 space-y-3 text-muted-foreground">
                  {["Cobrar um por um no WhatsApp", "Planilha que ninguém atualiza", "Chamada no papel, presença no chute", "Descobrir o atraso no fim do mês", "Aluno some e cancela sem aviso"].map((t) => (
                    <li key={t} className="flex gap-3"><span aria-hidden className="font-black text-[#6B3A1F]">×</span>{t}</li>
                  ))}
                </ul>
              </div>
              <div className="bg-[#0E3A5D] p-8 text-white">
                <h3 className="font-display text-fluid-xl font-extrabold">Com o FlowFight</h3>
                <ul className="mt-5 space-y-3 text-[#D7E6F2]">
                  {["A cobrança sai e se baixa sozinha", "Painel com quem pagou, vence e atrasou", "Presença registrada na porta", "Lembrete automático antes e depois do vencimento", "Aviso quando o aluno some da aula"].map((t) => (
                    <li key={t} className="flex gap-3"><span aria-hidden className="font-black text-[#FF7A1A]">✓</span>{t}</li>
                  ))}
                </ul>
              </div>
            </div>
          </Aparece>
        </section>

        <SecaoFlowQuest cta={CTA} texto={TESTE} />

        <section className="mx-auto grid max-w-6xl items-center gap-14 px-6 py-24 md:py-32 lg:grid-cols-2 lg:gap-20">
          <Aparece>
            <h2 className="font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">O dinheiro dos alunos cai na sua conta</h2>
            <p className="mt-5 text-fluid-base leading-relaxed text-muted-foreground">
              Cada academia tem a própria conta no Asaas, aberta pelo sistema em poucos minutos. Pix, boleto e cartão vão direto para ela. O FlowFight cobra só a mensalidade do sistema.
            </p>
          </Aparece>
          <Aparece atraso={150} className="rounded-2xl bg-surface p-6 sm:p-10">
            <FluxoDoDinheiro />
          </Aparece>
        </section>

        <section className="bg-primary py-20 text-primary-foreground md:py-28">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [<Numero key="a" alvo={TRIAL_DIAS_PADRAO} sufixo=" dias" />, "de teste grátis, sem cartão"],
              ["Pix, boleto, cartão", "na mesma cobrança"],
              ["WhatsApp e e-mail", "avisos automáticos para o aluno"],
              ["Dados separados", "por academia, com LGPD"],
            ].map(([a, b], i) => (
              <Aparece key={i} atraso={i * 100}>
                <p className="font-display text-fluid-xl font-extrabold leading-tight">{a}</p>
                <p className="mt-2 text-primary-foreground/85">{b as string}</p>
              </Aparece>
            ))}
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <Aparece>
            <h2 className="max-w-3xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Do cadastro ao primeiro aluno, com passo a passo</h2>
          </Aparece>
          <ol className="mt-14 grid gap-10 md:grid-cols-3">
            {COMECO.map((c, i) => (
              <Aparece como="li" key={c.t} atraso={i * 130}>
                <h3 className="font-display text-fluid-xl font-extrabold leading-tight tracking-tight">{c.t}</h3>
                <p className="mt-3 leading-relaxed text-muted-foreground">{c.d}</p>
              </Aparece>
            ))}
          </ol>
        </section>

        <section id="planos" className="bg-surface py-24 md:py-32">
          <div className="mx-auto max-w-6xl px-6">
            <Aparece>
              <h2 className="max-w-2xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Um plano para cada tamanho de academia</h2>
              <p className="mt-5 max-w-xl text-fluid-base text-muted-foreground">Todos os planos têm todas as funcionalidades. Muda só o número de alunos ativos.</p>
            </Aparece>
            <div className="mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {planos.map((p, i) => (
                <Aparece key={p.codigo} atraso={i * 120}>
                  <CartaoDePlano plano={p} destaque={p.codigo === "pro"} />
                </Aparece>
              ))}
            </div>
          </div>
        </section>

        <section id="perguntas" className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
            <Aparece>
              <h2 className="font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Perguntas de quem está decidindo</h2>
            </Aparece>
            <div className="space-y-3">
              {PERGUNTAS.map((q, i) => (
                <Aparece key={q.p} atraso={i * 60}>
                  <details className="group rounded-xl bg-surface p-5 transition-colors open:bg-surface">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-fluid-base font-bold">
                      {q.p}
                      <span aria-hidden className="text-2xl leading-none text-primary transition-transform group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 leading-relaxed text-muted-foreground">{q.r}</p>
                  </details>
                </Aparece>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 pb-28 md:pb-32">
          <Aparece className="rounded-3xl bg-sidebar px-8 py-16 text-sidebar-foreground sm:px-14">
            <h2 className="max-w-2xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-white text-balance">Seu próximo fim de mês pode ser diferente</h2>
            <p className="mt-5 max-w-xl text-fluid-base text-sidebar-foreground/80">Crie a conta, cadastre as turmas e matricule o primeiro aluno hoje. São {TRIAL_DIAS_PADRAO} dias para ver o sistema trabalhando por você.</p>
            <Button asChild size="lg" className={`mt-10 h-14 px-8 text-base font-bold transition-transform hover:-translate-y-0.5 ${CTA_CLASSE}`}>
              <Link to={CTA}>{TESTE}</Link>
            </Button>
          </Aparece>
        </section>
      </main>

      <footer className="bg-sidebar py-12 pb-24 text-sidebar-foreground md:pb-12">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6">
          <Logo variant="light" />
          <nav className="flex flex-wrap gap-8 text-sm" aria-label="Rodapé">
            <a href="#funcionalidades" className="hover:text-white">Funcionalidades</a>
            <a href="#planos" className="hover:text-white">Planos</a>
            <Link to="/auth" className="hover:text-white">Entrar</Link>
            <Link to={CTA} className="hover:text-white">Criar academia</Link>
          </nav>
          <p className="text-sm text-sidebar-foreground/60">© 2026 FlowFight Academy</p>
        </div>
      </footer>
      <BarraFixaNoCelular />
    </div>
  );
}
