import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { ArrowRight, Check, MapPin, Phone, Instagram, Shield, Award, Users } from "lucide-react";
import { money } from "@/lib/format";

export const Route = createFileRoute("/")({
  head: () => ({
    title: "Progressive BJJ | Jiu-Jitsu to Evolve",
    meta: [
      {
        name: "description",
        content: "A academia de Jiu-Jitsu Progressive em Joinville (Checkmat) oferece um ambiente premium para evolução técnica, física e mental através da arte suave.",
      },
      { property: "og:title", content: "Progressive BJJ | Jiu-Jitsu to Evolve" },
      {
        property: "og:description",
        content: "Ambiente premium, metodologia Checkmat e foco em evolução constante. Conheça nossos planos.",
      },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: LandingPage,
});

function LandingPage() {
  const { data: plans } = useQuery({
    queryKey: ["public-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("plans")
        .select(`
          id, name, description, unlimited, weekly_frequency, features,
          plan_prices(cycle, monthly_amount, months)
        `)
        .eq("active", true)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });

  return (
    <div className="min-h-screen bg-[#0D0D0F] text-[#F7F3EA] font-sans selection:bg-accent selection:text-accent-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-white/5 bg-[#0D0D0F]/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
            <a href="#metodologia" className="text-sm font-medium text-[#6B6A70] hover:text-[#F7F3EA] transition-colors">Metodologia</a>
            <a href="#planos" className="text-sm font-medium text-[#6B6A70] hover:text-[#F7F3EA] transition-colors">Planos</a>
            <Button asChild variant="outline" className="rounded-none border-white/10 hover:bg-white/5">
              <Link to="/auth">Área do Aluno</Link>
            </Button>
            <Button asChild className="rounded-none bg-[#F7F3EA] text-[#0D0D0F] hover:bg-[#D7D3CA]">
              <Link to="/matricula">Matricule-se</Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-screen flex-col items-center justify-center px-6 pt-20 text-center overflow-hidden bg-grid">
        <div className="relative z-10 w-full max-w-6xl animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <span className="eyebrow mb-6 inline-block text-accent">Joinville · SC · Checkmat BJJ</span>
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-[#F7F3EA] mb-8 text-balance uppercase">
            Jiu-Jitsu to <br /> Evolve
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-[#6B6A70] leading-relaxed mb-12 text-balance px-4">
            Uma experiência editorial no ensino da arte suave. 
            Ambiente premium, metodologia de elite e o compromisso inegociável com a sua evolução.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 px-4">
            <Button asChild size="lg" className="h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto min-w-[200px] bg-[#F7F3EA] text-[#0D0D0F] hover:bg-[#D7D3CA]">
              <Link to="/matricula">COMEÇAR AGORA</Link>
            </Button>
            <Button asChild variant="ghost" size="lg" className="h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto text-[#F7F3EA] hover:bg-white/5">
              <a href="#planos">VER PLANOS</a>
            </Button>
          </div>
        </div>

        {/* Floating Badges */}
        <div className="absolute bottom-12 left-6 hidden xl:block animate-in fade-in slide-in-from-left-8 duration-1000 delay-300">
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 px-4 py-2 bg-[#2A2A2E] border border-white/5">
              <Shield size={16} className="text-accent" />
              <span className="text-[10px] font-bold uppercase tracking-widest">Ambiente Seguro</span>
            </div>
            <div className="flex items-center gap-3 px-4 py-2 bg-[#2A2A2E] border border-white/5">
              <Award size={16} className="text-accent" />
              <span className="text-[10px] font-bold uppercase tracking-widest">Equipe Checkmat</span>
            </div>
          </div>
        </div>
      </section>

      {/* Methodology Section */}
      <section id="metodologia" className="bg-[#2A2A2E] py-32 px-6">
        <div className="mx-auto max-w-7xl">
          <div className="grid lg:grid-cols-2 gap-20 items-center">
            <div>
              <span className="eyebrow mb-6 inline-block text-accent">Nossa Essência</span>
              <h2 className="font-display text-fluid-3xl leading-tight mb-8">
                A EVOLUÇÃO NÃO É <br /> OPCIONAL.
              </h2>
              <p className="text-[#6B6A70] mb-12 leading-relaxed text-lg">
                Na Progressive, entendemos que o Jiu-Jitsu é mais que um esporte; é um processo contínuo de refinamento. Nossa estrutura foi desenhada para quem busca performance sem abrir mão do conforto e da exclusividade.
              </p>
              <div className="grid sm:grid-cols-2 gap-8">
                <div className="space-y-4">
                  <div className="h-10 w-10 flex items-center justify-center bg-white/5 border border-white/10">
                    <Users className="text-accent" size={20} />
                  </div>
                  <h4 className="font-bold uppercase tracking-wider text-sm">Comunidade</h4>
                  <p className="text-xs text-[#6B6A70]">Um ambiente focado no respeito mútuo e no crescimento coletivo.</p>
                </div>
                <div className="space-y-4">
                  <div className="h-10 w-10 flex items-center justify-center bg-white/5 border border-white/10">
                    <Shield className="text-accent" size={20} />
                  </div>
                  <h4 className="font-bold uppercase tracking-wider text-sm">Metodologia</h4>
                  <p className="text-xs text-[#6B6A70]">Currículo técnico estruturado baseado na linhagem Checkmat.</p>
                </div>
              </div>
            </div>
            <div className="relative aspect-[4/5] bg-neutral-900 overflow-hidden border border-white/5">
               {/* Placeholder for high-end editorial image */}
               <div className="absolute inset-0 flex items-center justify-center p-12">
                  <Logo variant="light" className="opacity-10 scale-150" />
               </div>
               <div className="absolute inset-0 bg-gradient-to-t from-[#0D0D0F] to-transparent opacity-60"></div>
               <div className="absolute bottom-10 left-10">
                  <p className="font-display text-2xl italic">"The mats don't lie."</p>
               </div>
            </div>
          </div>
        </div>
      </section>

      {/* Plans Section */}
      <section id="planos" className="py-32 px-6 bg-[#0D0D0F]">
        <div className="mx-auto max-w-7xl">
          <div className="mb-20 text-center">
            <span className="eyebrow mb-6 inline-block text-accent">Investimento</span>
            <h2 className="font-display text-fluid-3xl">ESCOLHA SEU FLUXO</h2>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {plans?.map((plan) => {
              const annualPrice = plan.plan_prices.find(p => p.cycle === 'anual' || p.months === 12);
              const monthlyPrice = plan.plan_prices.find(p => p.cycle === 'mensal' || p.months === 1);
              
              return (
                <div 
                  key={plan.id}
                  className="group relative flex flex-col p-8 bg-[#2A2A2E] border border-white/5 hover:border-accent/30 transition-all duration-500"
                >
                  <div className="mb-8">
                    <h3 className="font-display text-3xl mb-2">{plan.name}</h3>
                    <p className="text-xs text-[#6B6A70] uppercase tracking-widest font-bold">
                      {plan.unlimited ? 'Treinos Ilimitados' : `${plan.weekly_frequency}x por semana`}
                    </p>
                  </div>

                  <div className="mb-8 flex items-baseline gap-2">
                    <span className="text-4xl font-display">
                      {annualPrice ? money(annualPrice.monthly_amount) : monthlyPrice ? money(monthlyPrice.monthly_amount) : '---'}
                    </span>
                    <span className="text-xs text-[#6B6A70] uppercase tracking-widest font-bold">/ mês*</span>
                  </div>

                  <p className="text-sm text-[#6B6A70] mb-8 min-h-[48px]">
                    {plan.description}
                  </p>

                  <ul className="mb-12 space-y-4 flex-1">
                    {plan.features.map((feature: string, idx: number) => (
                      <li key={idx} className="flex items-center gap-3 text-xs uppercase tracking-wider">
                        <Check size={14} className="text-accent" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>

                  <Button asChild className="rounded-none h-14 bg-transparent border border-white/10 group-hover:bg-[#F7F3EA] group-hover:text-[#0D0D0F] transition-all duration-500">
                    <Link to="/matricula">SELECIONAR PLANO</Link>
                  </Button>
                </div>
              );
            })}
          </div>
          
          <div className="mt-12 text-center">
            <p className="text-[10px] text-[#6B6A70] uppercase tracking-widest">
              *Valores referentes ao plano anual. Consulte condições para outros ciclos.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0D0D0F] border-t border-white/5 pt-32 pb-20 px-6">
        <div className="mx-auto max-w-7xl">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-16 mb-20">
            <div className="lg:col-span-2">
              <Logo variant="light" className="mb-8" />
              <p className="text-[#6B6A70] max-w-sm mb-8 leading-relaxed">
                A Progressive BJJ é a unidade oficial da Checkmat em Joinville. 
                Focada em proporcionar um ambiente de excelência técnica e infraestrutura premium.
              </p>
              <div className="flex gap-6">
                <a href="#" className="text-[#6B6A70] hover:text-accent transition-colors"><Instagram size={20} /></a>
                <a href="#" className="text-[#6B6A70] hover:text-accent transition-colors"><Phone size={20} /></a>
              </div>
            </div>
            
            <div>
              <h4 className="font-bold uppercase tracking-widest text-xs mb-8">Unidade</h4>
              <ul className="space-y-4 text-sm text-[#6B6A70]">
                <li className="flex items-start gap-3">
                  <MapPin size={16} className="mt-1 shrink-0" />
                  <span>Rua Itaiópolis, 480 · Saguaçu<br />Joinville · SC</span>
                </li>
              </ul>
            </div>

            <div>
              <h4 className="font-bold uppercase tracking-widest text-xs mb-8">Legal</h4>
              <ul className="space-y-4 text-sm text-[#6B6A70]">
                <li><Link to="/auth" className="hover:text-[#F7F3EA] transition-colors">Termos de Uso</Link></li>
                <li><Link to="/auth" className="hover:text-[#F7F3EA] transition-colors">Privacidade</Link></li>
                <li><Link to="/auth" className="hover:text-[#F7F3EA] transition-colors">Admin Access</Link></li>
              </ul>
            </div>
          </div>
          
          <div className="flex flex-col md:flex-row justify-between items-center pt-10 border-t border-white/5 gap-6">
            <p className="text-[10px] text-[#6B6A70] uppercase tracking-[0.2em] font-bold">
              © 2026 Progressive BJJ · All rights reserved
            </p>
            <div className="flex items-center gap-2 px-3 py-1 border border-white/5 bg-white/5">
              <Shield size={10} className="text-accent" />
              <span className="text-[10px] text-[#6B6A70] uppercase font-bold tracking-widest">Powered by Progressive Systems</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}