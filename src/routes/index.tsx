import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { brl } from "@/lib/saas-painel";
import { TRIAL_DIAS_PADRAO } from "@/lib/academia-cadastro";
import { planosPublicosFn, type PlanoPublico } from "@/services/saas-planos-publicos.functions";

/** Página inicial do FlowFight Academy: o SaaS de gestão para academias de lutas. */
export const Route = createFileRoute("/")({
  loader: () => planosPublicosFn(),
  head: () => ({
    meta: [
      { title: "FlowFight Academy — Gestão para academias de lutas" },
      { name: "description", content: "Matrículas, cobrança por Pix, boleto e cartão, presença por reconhecimento facial e graduação de faixas em um só sistema. Teste grátis por 14 dias." },
    ],
  }),
  component: Inicio,
});

const CTA = "/criar-academia";

const FUNCIONALIDADES = [
  {
    titulo: "Mensalidade que se cobra sozinha",
    texto: "O aluno escolhe Pix, boleto ou cartão na matrícula e o sistema gera cada cobrança no vencimento. Quem atrasa recebe lembrete por WhatsApp e e-mail, e a baixa acontece quando o pagamento cai.",
    itens: ["Pix, boleto, cartão e Pix Automático", "Régua de cobrança por WhatsApp e e-mail", "Cupons de desconto e baixa manual"],
    quadro: "cobranca",
  },
  {
    titulo: "Presença sem papel e sem chamada",
    texto: "A câmera da recepção reconhece o aluno na porta e registra a presença na turma certa. O professor vê quem veio e quem está em atraso, sem perguntar nada.",
    itens: ["Reconhecimento facial com consentimento (LGPD)", "Check-in por geolocalização", "Aviso quando o aluno some por mais de uma semana"],
    quadro: "presenca",
  },
  {
    titulo: "Graduação com ciclo e histórico",
    texto: "Cada faixa tem o seu ciclo de graus. O sistema mostra quem está pronto para avaliação, o professor confirma e o histórico fica guardado para sempre.",
    itens: ["Regras de faixa e grau por modalidade", "Graduação em massa com um clique", "Comemoração e aviso ao aluno e à família"],
    quadro: "graduacao",
  },
] as const;

const PERGUNTAS = [
  { p: "Preciso de cartão de crédito para testar?", r: `Não. Você cria a academia, cadastra turmas e alunos e usa por ${TRIAL_DIAS_PADRAO} dias. Só escolhe um plano se quiser continuar.` },
  { p: "Serve para qual modalidade?", r: "Jiu-Jitsu, judô, muay thai, boxe, MMA e qualquer arte marcial com graduação por faixas. A parte financeira e de presença funciona para qualquer academia." },
  { p: "Como o dinheiro das mensalidades chega para mim?", r: "Cada academia usa a própria conta no Asaas. As mensalidades dos seus alunos vão direto para ela; o FlowFight não toca no seu dinheiro." },
  { p: "E se eu passar do limite de alunos do plano?", r: "O sistema avisa e bloqueia só novos cadastros. Quem já está matriculado continua normal, e você troca de plano quando quiser." },
  { p: "O que acontece se eu parar de pagar?", r: "A conta fica em modo somente leitura. Seus dados continuam guardados e voltam ao normal assim que a assinatura for regularizada." },
  { p: "Os dados dos meus alunos são separados dos de outras academias?", r: "Sim. Cada academia só enxerga os próprios dados, e as imagens do reconhecimento facial só são usadas com o consentimento do aluno." },
];

function Janela({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl bg-background shadow-[0_30px_80px_-30px_rgba(0,0,0,0.35)]" data-ui>
      <div className="flex items-center gap-2 bg-sidebar px-4 py-3">
        <span className="h-2.5 w-2.5 rounded-full bg-primary" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
        <span className="h-2.5 w-2.5 rounded-full bg-white/30" />
        <span className="ml-3 text-xs font-semibold text-white/80">{titulo}</span>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </div>
  );
}

function Linha({ esquerda, apoio, pill, tom }: { esquerda: string; apoio: string; pill: string; tom: "success" | "warning" | "danger" | "muted" | "gold" }) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-lg bg-surface px-3 py-2.5">
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold">{esquerda}</p>
        <p className="truncate text-xs text-muted-foreground">{apoio}</p>
      </div>
      <StatusPill tone={tom}>{pill}</StatusPill>
    </li>
  );
}

function QuadroDoHero() {
  return (
    <Janela titulo="FlowFight · Painel">
      <div className="grid grid-cols-3 gap-3">
        {[
          ["Receita do mês", "R$ 18.450"],
          ["Alunos ativos", "132"],
          ["Em atraso", "4"],
        ].map(([r, v]) => (
          <div key={r} className="rounded-lg bg-surface p-3">
            <p className="text-[11px] text-muted-foreground">{r}</p>
            <p className="tabular-nums mt-1 text-lg font-extrabold sm:text-xl">{v}</p>
          </div>
        ))}
      </div>
      <p className="mb-2 mt-5 text-sm font-bold">Hoje</p>
      <ul className="space-y-2">
        <Linha esquerda="Jiu-Jitsu Adulto · 19h" apoio="18 presenças registradas" pill="Em andamento" tom="success" />
        <Linha esquerda="Kids · 17h30" apoio="12 presenças registradas" pill="Encerrada" tom="muted" />
        <Linha esquerda="Muay Thai · 20h30" apoio="Professor Rafael" pill="Hoje" tom="gold" />
      </ul>
      <p className="mt-4 text-right text-[11px] text-muted-foreground">Dados de exemplo</p>
    </Janela>
  );
}

function QuadroDaFuncionalidade({ tipo }: { tipo: (typeof FUNCIONALIDADES)[number]["quadro"] }) {
  if (tipo === "cobranca")
    return (
      <Janela titulo="Financeiro · Mensalidades">
        <ul className="space-y-2">
          <Linha esquerda="Marina Souza" apoio="Pix · vence dia 10" pill="Pago" tom="success" />
          <Linha esquerda="Carlos Lima" apoio="Boleto · vence dia 12" pill="A vencer" tom="gold" />
          <Linha esquerda="Bruno Alves" apoio="Cartão · recorrente" pill="Pago" tom="success" />
          <Linha esquerda="Paula Reis" apoio="Pix · venceu dia 5" pill="Em atraso" tom="warning" />
        </ul>
        <p className="mt-4 rounded-lg bg-primary/10 px-3 py-2 text-xs font-medium">Lembrete de WhatsApp enviado para Paula Reis hoje às 09h.</p>
      </Janela>
    );
  if (tipo === "presenca")
    return (
      <Janela titulo="Terminal · Recepção">
        <div className="rounded-lg bg-surface p-5 text-center">
          <p className="text-xs text-muted-foreground">Presença registrada</p>
          <p className="mt-1 font-display text-2xl font-extrabold">Marina Souza</p>
          <p className="mt-1 text-sm text-muted-foreground">Jiu-Jitsu Adulto · 19h</p>
        </div>
        <ul className="mt-3 space-y-2">
          <Linha esquerda="Carlos Lima" apoio="19h02" pill="Presente" tom="success" />
          <Linha esquerda="Bruno Alves" apoio="19h05" pill="Procure o professor" tom="warning" />
        </ul>
      </Janela>
    );
  return (
    <Janela titulo="Graduação · Prontos para avaliar">
      <ul className="space-y-2">
        <Linha esquerda="Marina Souza" apoio="Faixa azul · 3 graus" pill="Pronta para o 4º grau" tom="success" />
        <Linha esquerda="Carlos Lima" apoio="Faixa branca · 4 graus" pill="Avaliação de faixa" tom="gold" />
        <Linha esquerda="Bruno Alves" apoio="Faixa roxa · 1 grau" pill="Faltam 41 dias" tom="muted" />
      </ul>
      <button type="button" className="mt-4 h-10 w-full rounded-md bg-primary text-sm font-bold text-primary-foreground">
        Confirmar graduações selecionadas
      </button>
    </Janela>
  );
}

function CartaoDePlano({ plano, destaque }: { plano: PlanoPublico; destaque: boolean }) {
  return (
    <div className={destaque ? "flex flex-col rounded-2xl bg-foreground p-8 text-background" : "flex flex-col rounded-2xl bg-surface p-8"}>
      <h3 className="font-display text-2xl font-extrabold">{plano.nome}</h3>
      <p className="tabular-nums mt-5 text-5xl font-extrabold tracking-tight">
        {brl(plano.precoCentavos)}
        <span className={destaque ? "text-base font-medium text-background/70" : "text-base font-medium text-muted-foreground"}> /mês</span>
      </p>
      <p className={destaque ? "mt-3 text-background/80" : "mt-3 text-muted-foreground"}>{plano.limiteAlunos ? `Até ${plano.limiteAlunos} alunos ativos` : "Alunos ilimitados"}</p>
      <ul className="mt-6 flex-1 space-y-2 text-sm">
        <li>Cobrança por Pix, boleto e cartão</li>
        <li>Presença por reconhecimento facial</li>
        <li>Graduação, loja e cupons</li>
        <li>WhatsApp e e-mail automáticos</li>
      </ul>
      <Button asChild size="lg" variant={destaque ? "default" : "outline"} className="mt-8 h-12 font-bold">
        <Link to={CTA}>Testar {TRIAL_DIAS_PADRAO} dias grátis</Link>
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
            <a href="#funcionalidades" className="hover:text-primary">Funcionalidades</a>
            <a href="#planos" className="hover:text-primary">Planos</a>
            <a href="#perguntas" className="hover:text-primary">Perguntas</a>
          </nav>
          <div className="flex items-center gap-3">
            <Link to="/auth" className="text-sm font-semibold hover:text-primary">Entrar</Link>
            <Button asChild className="h-11 px-4 font-bold sm:px-5">
              <Link to={CTA}>Teste grátis</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-6 pb-24 pt-12 md:pb-32 md:pt-20 lg:grid-cols-[1.05fr_1fr]">
          <div>
            <h1 className="font-display text-[clamp(2.25rem,8.5vw,4.75rem)] font-extrabold leading-[0.98] tracking-tight text-balance">Sua academia de lutas, sem planilha.</h1>
            <p className="mt-6 max-w-xl text-fluid-lg leading-relaxed text-muted-foreground">
              Matrículas, cobrança por Pix, boleto e cartão, presença por reconhecimento facial e graduação de faixas em um só sistema.
            </p>
            <div className="mt-10 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="h-14 px-8 text-base font-bold">
                <Link to={CTA}>Testar grátis por {TRIAL_DIAS_PADRAO} dias</Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-14 px-8 text-base font-bold">
                <a href="#planos">Ver planos</a>
              </Button>
            </div>
            <p className="mt-4 text-sm text-muted-foreground">Sem cartão de crédito. Você configura em minutos.</p>
          </div>
          <QuadroDoHero />
        </section>

        <section id="funcionalidades" className="bg-surface py-24 md:py-32">
          <div className="mx-auto max-w-6xl px-6">
            <h2 className="max-w-2xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Do primeiro treino ao pagamento do mês</h2>
            <div className="mt-20 space-y-28">
              {FUNCIONALIDADES.map((f, i) => (
                <article key={f.titulo} className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
                  <div className={i % 2 === 1 ? "lg:order-2" : ""}>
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
                  </div>
                  <div className={i % 2 === 1 ? "lg:order-1" : ""}>
                    <QuadroDaFuncionalidade tipo={f.quadro} />
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-primary py-20 text-primary-foreground md:py-28">
          <div className="mx-auto grid max-w-6xl gap-10 px-6 sm:grid-cols-2 lg:grid-cols-4">
            {[
              [`${TRIAL_DIAS_PADRAO} dias`, "de teste grátis, sem cartão"],
              ["Pix, boleto, cartão", "na mesma cobrança"],
              ["Avisos automáticos", "por WhatsApp e e-mail"],
              ["Dados separados", "por academia, com LGPD"],
            ].map(([a, b]) => (
              <div key={a}>
                <p className="font-display text-fluid-xl font-extrabold leading-tight">{a}</p>
                <p className="mt-2 text-primary-foreground/85">{b}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="planos" className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <h2 className="max-w-2xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Um plano para cada academia</h2>
          <p className="mt-5 max-w-xl text-fluid-base text-muted-foreground">Todos os planos têm todas as funcionalidades. Muda só o número de alunos ativos.</p>
          <div className="mt-14 grid gap-6 lg:grid-cols-3">
            {planos.map((p, i) => (
              <CartaoDePlano key={p.codigo} plano={p} destaque={i === 1} />
            ))}
          </div>
        </section>

        <section id="perguntas" className="bg-surface py-24 md:py-32">
          <div className="mx-auto grid max-w-6xl gap-12 px-6 lg:grid-cols-[1fr_1.6fr]">
            <h2 className="font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-balance">Perguntas frequentes</h2>
            <div className="space-y-3">
              {PERGUNTAS.map((q) => (
                <details key={q.p} className="group rounded-xl bg-background p-5 open:shadow-sm">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-fluid-base font-bold">
                    {q.p}
                    <span aria-hidden className="text-2xl leading-none text-primary transition-transform group-open:rotate-45">+</span>
                  </summary>
                  <p className="mt-3 leading-relaxed text-muted-foreground">{q.r}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-24 md:py-32">
          <div className="rounded-3xl bg-sidebar px-8 py-16 text-sidebar-foreground sm:px-14">
            <h2 className="max-w-2xl font-display text-fluid-3xl font-extrabold leading-[1.02] tracking-tight text-white text-balance">Comece a organizar a sua academia hoje</h2>
            <p className="mt-5 max-w-xl text-fluid-base text-sidebar-foreground/80">Crie a conta, cadastre as turmas e matricule o primeiro aluno ainda hoje.</p>
            <Button asChild size="lg" className="mt-10 h-14 px-8 text-base font-bold">
              <Link to={CTA}>Testar grátis por {TRIAL_DIAS_PADRAO} dias</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="bg-sidebar py-12 text-sidebar-foreground">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-6 px-6">
          <Logo />
          <nav className="flex flex-wrap gap-8 text-sm" aria-label="Rodapé">
            <a href="#funcionalidades" className="hover:text-white">Funcionalidades</a>
            <a href="#planos" className="hover:text-white">Planos</a>
            <Link to="/auth" className="hover:text-white">Entrar</Link>
            <Link to={CTA} className="hover:text-white">Criar academia</Link>
          </nav>
          <p className="text-sm text-sidebar-foreground/60">© 2026 FlowFight Academy</p>
        </div>
      </footer>
    </div>
  );
}

