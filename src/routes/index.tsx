import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, ShieldCheck, Users2, Clock, Trophy, HeartHandshake } from "lucide-react";
import heroImage from "@/assets/hero-bjj.jpg";
import { Logo } from "@/components/brand/Logo";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { weekdaysLabel } from "@/lib/checkmat";
import { timeBR } from "@/lib/format";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Progressive BJJ — Jiu-Jitsu Checkmat" },
      {
        name: "description",
        content:
          "Treine Jiu-Jitsu na Progressive / Checkmat. Turmas para todos os níveis, professores faixa-preta e planos para cada rotina.",
      },
      { property: "og:title", content: "Progressive BJJ — Jiu-Jitsu Checkmat" },
      {
        property: "og:description",
        content: "Turmas para todos os níveis, professores faixa-preta e planos para cada rotina.",
      },
    ],
  }),
  component: LandingPage,
});

const BENEFITS = [
  { icon: Trophy, title: "Time Checkmat", text: "Metodologia e linhagem de uma das maiores equipes do mundo." },
  { icon: Users2, title: "Turmas por nível", text: "Iniciantes, avançados e kids treinando no ritmo certo." },
  { icon: ShieldCheck, title: "Evolução acompanhada", text: "Presença, frequência e graduação registradas de verdade." },
  { icon: HeartHandshake, title: "Ambiente de respeito", text: "Tatame limpo, disciplina e gente que treina junto." },
];

function LandingPage() {
  const { data: plans, isLoading } = useQuery({
    queryKey: ["public-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("plans")
        .select("id, code, name, description, features, unlimited, weekly_frequency, sort_order")
        .eq("active", true)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });

  const { data: classes } = useQuery({
    queryKey: ["public-classes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("id, name, weekdays, start_time, end_time, age_group")
        .eq("active", true)
        .order("start_time");
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="min-h-screen bg-background">
      <header className="absolute inset-x-0 top-0 z-20">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
          <Logo variant="light" />
          <nav className="flex items-center gap-2">
            <Link
              to="/auth"
              className="rounded-md px-4 py-2 text-sm font-medium text-ink-foreground/80 transition-colors hover:text-ink-foreground"
            >
              Entrar
            </Link>
            <Link
              to="/matricula"
              search={{ plano: "" }}
              className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-red transition-colors hover:bg-primary/90"
            >
              Matricular
            </Link>
          </nav>
        </div>
      </header>

      {/* HERO */}
      <section className="surface-ink relative overflow-hidden">
        <img
          src={heroImage}
          alt="Atletas treinando Jiu-Jitsu no tatame da Progressive Checkmat"
          width={1600}
          height={1104}
          className="absolute inset-0 h-full w-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-ink via-ink/85 to-ink/30" />
        <div className="relative mx-auto max-w-6xl px-5 pb-24 pt-36 lg:pb-32 lg:pt-44">
          <p className="eyebrow text-gold">Progressive · Checkmat Brasil</p>
          <h1 className="mt-5 max-w-3xl font-display text-5xl leading-[1.05] text-ink-foreground sm:text-6xl lg:text-7xl">
            O tatame que transforma
            <span className="text-primary"> disciplina em resultado.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-foreground/75">
            Jiu-Jitsu para quem quer começar, competir ou simplesmente treinar bem. Turmas todos os
            dias, professores faixa-preta e acompanhamento real da sua evolução.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              to="/matricula"
              search={{ plano: "" }}
              className="inline-flex items-center gap-2 rounded-md bg-primary px-6 py-3.5 text-sm font-bold uppercase tracking-wide text-primary-foreground shadow-red transition-transform hover:-translate-y-0.5"
            >
              Quero me matricular
              <ArrowRight className="h-4 w-4" />
            </Link>
            <a
              href="#planos"
              className="rounded-md border border-ink-foreground/25 px-6 py-3.5 text-sm font-semibold text-ink-foreground transition-colors hover:bg-ink-foreground/10"
            >
              Ver planos
            </a>
          </div>

          <dl className="mt-14 grid max-w-2xl grid-cols-3 gap-6 border-t border-ink-foreground/15 pt-8">
            {[
              { k: "Kids ao avançado", v: "Todas as idades" },
              { k: "Faixas-pretas", v: "Professores" },
              { k: "Adesão grátis", v: "Todos os planos" },
            ].map((s) => (
              <div key={s.k}>
                <dt className="num text-xl text-gold">{s.v}</dt>
                <dd className="mt-1 text-xs text-ink-foreground/60">{s.k}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* BENEFÍCIOS */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <p className="eyebrow text-primary">Por que a Progressive</p>
        <h2 className="mt-3 max-w-2xl text-4xl leading-tight">
          Uma academia organizada muda a forma como você evolui.
        </h2>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {BENEFITS.map((b) => (
            <div
              key={b.title}
              className="rounded-lg border border-border bg-card p-6 transition-shadow hover:shadow-elevate"
            >
              <b.icon className="h-6 w-6 text-primary" />
              <h3 className="mt-4 text-lg">{b.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{b.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* HORÁRIOS */}
      <section className="border-y border-border bg-secondary/60">
        <div className="mx-auto max-w-6xl px-5 py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow text-primary">Horários</p>
              <h2 className="mt-3 text-4xl">Escolha o treino que cabe na sua rotina.</h2>
            </div>
            <Clock className="hidden h-8 w-8 text-muted-foreground sm:block" />
          </div>

          {classes && classes.length > 0 ? (
            <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {classes.map((c) => (
                <div key={c.id} className="rounded-lg border border-border bg-card p-5">
                  <p className="num text-2xl text-foreground">
                    {timeBR(c.start_time)}
                    {c.end_time && <span className="text-muted-foreground"> – {timeBR(c.end_time)}</span>}
                  </p>
                  <p className="mt-2 font-semibold">{c.name}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{weekdaysLabel(c.weekdays)}</p>
                  {c.age_group && <p className="eyebrow mt-3 text-primary">{c.age_group}</p>}
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-10 rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center">
              <p className="text-foreground">A grade de horários está sendo atualizada.</p>
              <p className="mt-2 text-sm text-muted-foreground">
                Fale com a recepção para conhecer os treinos da semana.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* PLANOS */}
      <section id="planos" className="mx-auto max-w-6xl px-5 py-20">
        <p className="eyebrow text-primary">Planos</p>
        <h2 className="mt-3 max-w-2xl text-4xl leading-tight">
          Três caminhos. O mesmo compromisso com a sua evolução.
        </h2>
        <p className="mt-3 max-w-xl text-sm text-muted-foreground">
          Todos os planos têm taxa de adesão grátis. Os valores são apresentados durante a matrícula.
        </p>

        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {isLoading &&
            [0, 1, 2].map((i) => <Skeleton key={i} className="h-80 w-full rounded-lg" />)}

          {plans?.map((plan, index) => {
            const highlight = index === 1;
            return (
              <div
                key={plan.id}
                className={
                  highlight
                    ? "surface-ink relative flex flex-col rounded-lg border border-gold/40 p-7 shadow-elevate"
                    : "flex flex-col rounded-lg border border-border bg-card p-7"
                }
              >
                {highlight && (
                  <span className="eyebrow absolute -top-3 left-7 rounded-full bg-gold px-3 py-1 text-gold-foreground">
                    Mais escolhido
                  </span>
                )}
                <p className={highlight ? "eyebrow text-gold" : "eyebrow text-primary"}>
                  {plan.unlimited ? "Ilimitado" : `${plan.weekly_frequency}x por semana`}
                </p>
                <h3
                  className={
                    highlight
                      ? "mt-3 font-display text-3xl text-ink-foreground"
                      : "mt-3 font-display text-3xl"
                  }
                >
                  {plan.name}
                </h3>
                <p
                  className={
                    highlight
                      ? "mt-3 text-sm leading-relaxed text-ink-foreground/70"
                      : "mt-3 text-sm leading-relaxed text-muted-foreground"
                  }
                >
                  {plan.description}
                </p>
                <ul className="mt-6 flex-1 space-y-2.5">
                  {plan.features.map((f) => (
                    <li
                      key={f}
                      className={
                        highlight
                          ? "flex gap-2 text-sm text-ink-foreground/85"
                          : "flex gap-2 text-sm text-foreground"
                      }
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Link
                  to="/matricula"
                  search={{ plano: plan.code }}
                  className={
                    highlight
                      ? "mt-7 inline-flex items-center justify-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-bold uppercase tracking-wide text-primary-foreground transition-colors hover:bg-primary/90"
                      : "mt-7 inline-flex items-center justify-center gap-2 rounded-md border border-foreground/15 px-5 py-3 text-sm font-bold uppercase tracking-wide text-foreground transition-colors hover:bg-muted"
                  }
                >
                  Quero me matricular
                </Link>
              </div>
            );
          })}
        </div>
      </section>

      {/* CTA FINAL */}
      <section className="surface-ink bg-grid">
        <div className="mx-auto max-w-4xl px-5 py-24 text-center">
          <h2 className="font-display text-4xl text-ink-foreground sm:text-5xl">
            Sua primeira aula começa com uma decisão.
          </h2>
          <p className="mx-auto mt-4 max-w-lg text-sm text-ink-foreground/70">
            Matrícula 100% pelo celular, em poucos minutos. Sem burocracia e sem taxa de adesão.
          </p>
          <Link
            to="/matricula"
            search={{ plano: "" }}
            className="mt-9 inline-flex items-center gap-2 rounded-md bg-primary px-8 py-4 text-sm font-bold uppercase tracking-wide text-primary-foreground shadow-red transition-transform hover:-translate-y-0.5"
          >
            Quero me matricular
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </section>

      <footer className="surface-ink border-t border-sidebar-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 py-8">
          <Logo variant="light" />
          <p className="text-xs text-ink-foreground/50">
            © {new Date().getFullYear()} Progressive BJJ · Checkmat Brasil
          </p>
          <Link to="/auth" className="text-xs text-ink-foreground/70 hover:text-primary">
            Área do aluno
          </Link>
        </div>
      </footer>
    </div>
  );
}
