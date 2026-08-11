import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check, CalendarDays, Users, Flame } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Progressive Checkmat BJJ | Jiu-Jitsu" },
      {
        name: "description",
        content: "Progressive Checkmat BJJ. Treinamento de Jiu-Jitsu para evolução, disciplina e técnica.",
      },
      { property: "og:title", content: "Progressive Checkmat BJJ | Jiu-Jitsu" },
      {
        property: "og:description",
        content: "Treinamento de Jiu-Jitsu para evolução, disciplina e técnica.",
      },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  const { data: plans = [] } = useQuery({
    queryKey: ["public-plans"],
    queryFn: async () => {
      const { data } = await supabase
        .from("plans")
        .select("*")
        .eq("active", true)
        .order("sort_order");
      return data ?? [];
    },
  });


  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-border/10 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
            <a href="#sobre" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">A Progressive</a>
            <a href="#metodologia" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Metodologia</a>
            <a href="#planos" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Planos</a>
            <a href="#treinos" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Treinos</a>
            <Button asChild variant="default" className="rounded-none px-8 bg-accent text-accent-foreground font-bold">
              <Link to="/matricula" search={{ plano: "" }}>Matricule-se</Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero */}
      <section className="relative flex min-h-[80vh] flex-col items-center justify-center px-6 pt-24 text-center overflow-hidden bg-grid">
        <div className="relative z-10 w-full max-w-6xl">
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-foreground mb-8 text-balance">
            JIU-JITSU PARA<br />EVOLUIR.
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-muted-foreground leading-relaxed mb-12 text-balance px-4">
            Treine Jiu-Jitsu em uma metodologia pensada para desenvolver técnica, disciplina e evolução dentro e fora do tatame.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6">
            <Button asChild size="lg" className="h-14 rounded-none px-10 text-base font-bold bg-primary text-primary-foreground">
              <Link to="/matricula" search={{ plano: "" }}>QUERO ME MATRICULAR</Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-14 rounded-none px-10 text-base font-bold">
              <a href="#sobre">CONHEÇA A PROGRESSIVE</a>
            </Button>
          </div>
        </div>
      </section>

      {/* Sobre */}
      <section id="sobre" className="py-24 px-6 bg-surface">
        <div className="mx-auto max-w-7xl grid md:grid-cols-2 gap-16 items-center">
          <div>
            <h2 className="font-display text-fluid-3xl mb-8">A Progressive</h2>
            <p className="text-muted-foreground leading-relaxed text-fluid-base mb-6">
              Mais do que uma academia de Jiu-Jitsu, somos uma comunidade dedicada à formação técnica e humana. Nossa metodologia, baseada nos fundamentos da Checkmat, prioriza o desenvolvimento contínuo de cada aluno.
            </p>
            <p className="text-muted-foreground leading-relaxed text-fluid-base">
              Seja para defesa pessoal, competição ou busca por disciplina, nosso ambiente oferece o suporte necessário para você atingir seu potencial máximo.
            </p>
          </div>
          <div className="bg-surface-secondary aspect-square rounded-sm" />
        </div>
      </section>

      {/* Metodologia */}
      <section id="metodologia" className="py-24 px-6 bg-background">
        <div className="mx-auto max-w-7xl text-center mb-16">
          <h2 className="font-display text-fluid-3xl mb-4">Nossa Metodologia</h2>
          <p className="text-muted-foreground text-fluid-base max-w-2xl mx-auto">
            Focamos no essencial para garantir progresso consistente e aprendizado duradouro.
          </p>
        </div>
        <div className="mx-auto max-w-7xl grid md:grid-cols-3 gap-8">
          {[
            { title: "Técnica Refinada", icon: Flame },
            { title: "Disciplina Constante", icon: Users },
            { title: "Evolução Gradual", icon: CalendarDays },
          ].map((item, i) => (
            <div key={i} className="p-8 border border-border bg-surface rounded-sm">
              <item.icon className="h-8 w-8 text-accent mb-6" />
              <h3 className="text-xl font-bold mb-4">{item.title}</h3>
              <p className="text-muted-foreground text-sm">Foco em detalhes que fazem a diferença em cada movimento do Jiu-Jitsu.</p>
            </div>
          ))}
        </div>
      </section>

      {/* Planos */}
      <section id="planos" className="py-24 px-6 bg-surface">
        <div className="mx-auto max-w-7xl">
          <h2 className="font-display text-fluid-3xl mb-16 text-center">Nossos Planos</h2>
          <div className="grid md:grid-cols-3 gap-8">
            {plans.map((plan: any) => (
              <div key={plan.id} className="p-8 border border-border bg-background rounded-sm flex flex-col">
                <h3 className="text-2xl font-bold mb-6">{plan.name.replace("Checkmat ", "").replace(" 2x", "").replace(" 3x", "").replace(" Ilimitado", "")}</h3>
                <ul className="space-y-4 mb-8 flex-1">
                  {plan.features.map((f: string) => (
                    <li key={f} className="flex gap-3 text-sm text-muted-foreground">
                      <Check className="h-4 w-4 text-accent" /> {f}
                    </li>
                  ))}
                </ul>
                <Button asChild variant="outline" className="w-full rounded-none">
                  <Link to="/matricula" search={{ plano: plan.id }}>QUERO CONHECER</Link>
                </Button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Treinos */}
      <section id="treinos" className="py-24 px-6 bg-background text-center">
        <div className="mx-auto max-w-3xl">
          <h2 className="font-display text-fluid-3xl mb-8">Nossos Treinos</h2>
          <p className="text-muted-foreground text-fluid-base mb-12">
            Dispomos de uma grade completa de turmas. Para conferir o horário que melhor se adapta à sua rotina, entre em contato conosco diretamente na recepção.
          </p>
          <Button asChild variant="outline" className="rounded-none">
            <a href="https://wa.me/55..." target="_blank" rel="noreferrer">Falar com a recepção</a>
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-background border-t border-border/10 py-12 px-6 text-center">
        <div className="mx-auto max-w-7xl flex flex-col items-center gap-6">
          <Logo variant="light" compact />
          <p className="text-xs text-muted-foreground">© 2026 Progressive Checkmat BJJ</p>
          <div className="flex gap-4">
            <Link to="/auth" className="text-[10px] text-muted-foreground/50 uppercase tracking-widest hover:text-accent">Acesso Administrativo</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
