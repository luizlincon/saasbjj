/**
 * CRITICAL: LANDING PAGE IS FROZEN.
 *
 * Official checkpoint: 8bd08c2
 *
 * DO NOT MODIFY THIS FILE FOR:
 * - audits
 * - technical reports
 * - diagnostics
 * - protocols
 * - logs
 * - development notes
 *
 * Audit reports must NEVER be rendered in route "/".
 *
 * Only modify this file when the user explicitly requests:
 * "ALTERAR LANDING PAGE".
 *
 * 2026-11-26: o dono pediu a grade horária na página (seção "grade", componente GradeHoraria, link no menu), lida das turmas ativas da aba Turmas. Nada mais mudou.
 * 2026-11-14: o dono pediu animações de rolagem "estilo cinema" nos elementos que já existem (sem vídeo).
 * Só foram acrescentados atributos `data-cn*`, classes `cn-*`, o CinemaTitulo e o CinemaProvider (src/components/cinema).
 * Texto, links, planos e estrutura continuam os mesmos.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";
import { ChessPattern } from "@/components/xadrez/ChessPattern";
import { ChessDivider } from "@/components/xadrez/ChessDivider";
import { PecaCavalo, PecaPeao, PecaRei } from "@/components/xadrez/Pecas";
import { CinemaProvider, CinemaTitulo } from "@/components/cinema/Cinema";
import { GradeHoraria } from "@/components/landing/GradeHoraria";
import { carregarGradePublicaFn } from "@/services/grade-publica.functions";

const ENDERECO = "St. Tradicional, Quadra 75 · Planaltina, Brasília - DF · CEP 73330-107";
const INSTAGRAM = "https://www.instagram.com/checkmatplanaltina";
const WHATSAPP = "https://wa.me/5561998884730?text=" + encodeURIComponent("Olá! Vim pelo site da Progressive e gostaria de mais informações.");
const LINK_MAPS = "https://share.google/xYomqdaqAbXDkHPgW";
const CONSULTA_MAPS = encodeURIComponent("Progressive Jiu-Jitsu, St. Tradicional Q 75, Planaltina, Brasília - DF, 73330-107");
const ROTA_MAPS = `https://www.google.com/maps/dir/?api=1&destination=${CONSULTA_MAPS}`;
const MAPA_EMBED = `https://www.google.com/maps?q=${CONSULTA_MAPS}&output=embed`;

export const Route = createFileRoute("/")({
  loader: () => carregarGradePublicaFn(),
  component: LandingPage,
});

function LandingPage() {
  const turmas = Route.useLoaderData();
  return (
    <CinemaProvider>
    <div className="min-h-dvh bg-background text-foreground font-sans selection:bg-accent selection:text-accent-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-border/10 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
            <a href="#planos" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Planos</a>
            <a href="#grade" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Grade de horários</a>
            <Link to="/aula-experimental" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Agendar aula experimental</Link>
            <Link to="/loja" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">+Progressive Shop</Link>
            <Link to="/segunda-via" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">2ª via do pagamento</Link>
            <Link to="/cronometro" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Cronômetro</Link>
            <Link to="/auth" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Já sou aluno</Link>
            <Button asChild variant="default" className="rounded-none px-8">
              <Link to="/matricula" search={{ plano: "" }}>Matricule-se</Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-[90svh] flex-col items-center justify-center px-6 pt-24 text-center overflow-hidden bg-grid" data-cn-hero>
        <div data-cn-fundo className="absolute -inset-y-24 inset-x-0"><ChessPattern opacidade={0.05} /></div>
        <div data-cn-saida className="relative z-10 w-full max-w-6xl"><div className="w-full">
          <span className="cn-h-1 eyebrow mb-6 inline-block text-muted">Checkmat Brasil</span>
          <h1 className="cn-h-titulo font-display text-fluid-hero tracking-tight leading-[0.85] text-foreground mb-8 text-balance">
            PROGRESSIVE
          </h1>
          <p className="cn-h-2 mx-auto max-w-2xl text-fluid-lg text-muted-foreground leading-relaxed mb-12 text-balance px-4">
            Jiu-Jitsu para quem busca evolução. Treino. Disciplina. Técnica. Excelência editorial no tatame.
          </p>
          <div className="cn-h-3 flex flex-col sm:flex-row items-center justify-center gap-6 px-4">
            <Button asChild size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto min-w-[200px] min-h-[44px]">
              <Link to="/matricula" search={{ plano: "" }}>CONHEÇA A PROGRESSIVE</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold border-muted text-foreground hover:bg-surface w-full sm:w-auto min-w-[200px] min-h-[44px]">
              <Link to="/matricula" search={{ plano: "" }}>QUERO ME MATRICULAR</Link>
            </Button>
          </div>
          <div className="cn-h-3 mt-6 flex justify-center px-4">
            <Button asChild variant="outline" size="lg" className="h-12 rounded-none border-muted px-8 text-base font-bold text-foreground hover:bg-surface w-full sm:w-auto min-h-[44px]">
              <Link to="/aula-experimental">Agendar aula experimental</Link>
            </Button>
          </div>
          {/* Atalhos para quem já é aluno; o menu do topo some no celular. */}
          <div className="cn-h-4 mt-8 flex flex-col items-center justify-center gap-3 text-sm sm:flex-row sm:gap-8">
            <Link to="/auth" className="font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              Já sou aluno · entrar
            </Link>
            <Link to="/segunda-via" className="font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              2ª via do pagamento
            </Link>
            <Link to="/cronometro" className="font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
              Cronômetro de Jiu-Jitsu
            </Link>
          </div>
        </div></div>
        
        {/* Subtle decorative element */}
        <div className="absolute bottom-0 left-0 right-0 h-32 md:h-64 bg-gradient-to-t from-background to-transparent pointer-events-none" />
      </section>

      <div data-cn="largura"><ChessDivider /></div>

      {/* Plans Section */}
      <section id="planos" className="relative overflow-hidden bg-surface py-20 md:py-32 px-4 sm:px-6">
        <div className="relative z-10 mx-auto max-w-7xl">
          <div className="mb-16 md:mb-20 text-center px-4">
            <span data-cn="subir" className="eyebrow text-muted-foreground mb-4 inline-block">Nossos Planos</span>
            <CinemaTitulo as="h2" className="font-display text-fluid-3xl text-foreground text-balance" atraso={120}>Escolha sua jornada</CinemaTitulo>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-6 xl:gap-8 items-stretch">
            {/* Guerreiro */}
            <div data-cn="card" data-cn-delay="0" className="group border border-border/20 bg-background p-8 sm:p-10 transition-all hover:border-accent flex flex-col h-full">
              <PecaPeao className="mb-3 h-8 w-8 text-accent/70" />
              <h3 className="font-display text-fluid-xl mb-2 text-foreground">CHECKMAT GUERREIRO</h3>
              <p className="text-muted-foreground mb-6 uppercase tracking-widest text-[10px] sm:text-xs font-bold">2x por semana</p>
              <p className="text-muted-foreground text-fluid-sm leading-relaxed mb-8 flex-grow">
                Ideal para quem está começando sua jornada ou possui agenda limitada, mas não abre mão da excelência.
              </p>
              <ul className="space-y-4 mb-10 text-fluid-sm text-foreground">
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Acesso a 2 aulas semanais</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>App de acompanhamento</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Material didático</span></li>
              </ul>
              <Button asChild variant="outline" className="w-full rounded-none group-hover:bg-accent group-hover:text-accent-foreground border-border/20 transition-all min-h-[48px]">
                <Link to="/matricula" search={{ plano: "guerreiro" }}>Escolher Guerreiro</Link>
              </Button>
            </div>

            {/* Competidor - Destacado */}
            <div data-cn="card" data-cn-delay="160" className="group border border-accent bg-accent p-8 sm:p-10 text-accent-foreground shadow-2xl relative z-10 flex flex-col h-full lg:scale-105">
              <div className="absolute top-0 right-0 p-4">
                <span className="text-[10px] font-bold uppercase tracking-widest">Mais Procurado</span>
              </div>
              <PecaCavalo className="mb-3 h-8 w-8 opacity-70" />
              <h3 className="font-display text-fluid-xl mb-2">CHECKMAT COMPETIDOR</h3>
              <p className="mb-6 uppercase tracking-widest text-[10px] sm:text-xs font-bold opacity-80">3x por semana</p>
              <p className="text-fluid-sm leading-relaxed mb-8 opacity-90 flex-grow">
                O equilíbrio perfeito entre volume de treino e recuperação. Focado em quem deseja resultados sólidos.
              </p>
              <ul className="space-y-4 mb-10 text-fluid-sm">
                <li className="flex items-start gap-3"><Check size={16} className="mt-0.5 shrink-0" /> <span>Acesso a 3 aulas semanais</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="mt-0.5 shrink-0" /> <span>Preparação para campeonatos</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="mt-0.5 shrink-0" /> <span>Suporte do time técnico</span></li>
              </ul>
              <Button asChild className="w-full rounded-none bg-foreground text-background hover:opacity-90 transition-all min-h-[48px]">
                <Link to="/matricula" search={{ plano: "competidor" }}>Escolher Competidor</Link>
              </Button>
            </div>

            {/* Elite */}
            <div data-cn="card" data-cn-delay="320" className="group border border-border/20 bg-background p-8 sm:p-10 transition-all hover:border-accent flex flex-col h-full">
              <PecaRei className="mb-3 h-8 w-8 text-accent/70" />
              <h3 className="font-display text-fluid-xl mb-2 text-foreground">CHECKMAT ELITE</h3>
              <p className="text-muted-foreground mb-6 uppercase tracking-widest text-[10px] sm:text-xs font-bold">Ilimitado</p>
              <p className="text-muted-foreground text-fluid-sm leading-relaxed mb-8 flex-grow">
                Para quem vive o estilo de vida do Jiu-Jitsu. Acesso total a todas as turmas e horários.
              </p>
              <ul className="space-y-4 mb-10 text-fluid-sm text-foreground">
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Acesso ilimitado</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Seminários exclusivos</span></li>
                <li className="flex items-start gap-3"><Check size={16} className="text-accent mt-0.5 shrink-0" /> <span>Uma hora aula por mês privada com professor a sua escolha.</span></li>
              </ul>
              <Button asChild variant="outline" className="w-full rounded-none group-hover:bg-accent group-hover:text-accent-foreground border-border/20 transition-all min-h-[48px]">
                <Link to="/matricula" search={{ plano: "elite" }}>Escolher Elite</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div data-cn="largura"><ChessDivider /></div>

      {/* Grade de horários */}
      {turmas.length > 0 && (
      <>
      <section id="grade" className="relative overflow-hidden bg-surface px-4 py-20 sm:px-6 md:py-28">
        <div className="relative z-10 mx-auto max-w-7xl text-center">
          <span data-cn="subir" className="eyebrow mb-4 inline-block text-muted">Aulas</span>
          <CinemaTitulo as="h2" className="font-display text-fluid-3xl tracking-tight text-foreground" atraso={120}>Nossa grade horária</CinemaTitulo>
          <div className="text-left"><GradeHoraria turmas={turmas} /></div>
        </div>
      </section>

      <div data-cn="largura"><ChessDivider /></div>
      </>
      )}

      {/* +Progressive Shop */}
      <section id="shop" className="relative overflow-hidden bg-background px-4 py-20 text-center sm:px-6 md:py-28">
        <div className="relative z-10 mx-auto max-w-3xl">
          <span data-cn="subir" className="eyebrow mb-4 inline-block text-muted">Loja oficial</span>
          <CinemaTitulo as="h2" className="font-display text-fluid-3xl tracking-tight text-foreground" atraso={120}>+Progressive Shop</CinemaTitulo>
          <p data-cn="subir" data-cn-delay="200" className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Kimonos, camisetas e acessórios para vestir o jiu-jitsu. Pague com PIX e retire na academia.
          </p>
          <Button asChild size="lg" data-cn="zoom" data-cn-delay="350" className="mt-8 h-14 rounded-none px-10 text-base font-bold">
            <Link to="/loja">Entrar na loja</Link>
          </Button>
        </div>
      </section>

      <div data-cn="largura"><ChessDivider /></div>

      {/* Instagram e WhatsApp */}
      <section id="redes" className="relative overflow-hidden bg-surface py-20 md:py-28 px-4 sm:px-6">
        <div className="relative z-10 mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1fr_1.2fr] lg:items-start">
          <div>
            <span data-cn="subir" className="eyebrow mb-4 inline-block text-muted">Acompanhe a gente</span>
            <CinemaTitulo as="h2" className="font-display text-fluid-xl tracking-tight text-foreground mb-6" atraso={120}>Últimas do tatame</CinemaTitulo>
            <p data-cn="subir" data-cn-delay="180" className="text-lg text-muted-foreground leading-relaxed">
              Fotos, graduações e novidades da Checkmat Planaltina. Fale com a gente direto pelo WhatsApp.
            </p>
            <div data-cn="subir" data-cn-delay="300" className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="rounded-none px-8 font-bold">
                <a href={WHATSAPP} target="_blank" rel="noreferrer">Chamar no WhatsApp · (61) 99888-4730</a>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-none px-8 font-bold border-muted text-foreground hover:bg-surface">
                <a href={INSTAGRAM} target="_blank" rel="noreferrer">@checkmatplanaltina</a>
              </Button>
            </div>
          </div>
          <div data-cn="cortina" className="mx-auto w-full max-w-[540px] overflow-hidden border border-border/20 bg-background">
            <iframe
              title="Instagram @checkmatplanaltina"
              src={INSTAGRAM + "/embed"}
              className="h-[620px] w-full border-0 bg-white"
              loading="lazy"
              scrolling="no"
              allowTransparency
            />
          </div>
        </div>
      </section>

      <div data-cn="largura"><ChessDivider /></div>

      {/* Localização */}
      <section id="localizacao" className="relative overflow-hidden bg-background py-20 md:py-28 px-4 sm:px-6 border-t border-border/10">
        <div className="relative z-10 mx-auto grid max-w-7xl gap-10 lg:grid-cols-[1fr_1.4fr] lg:items-center">
          <div>
            <span data-cn="subir" className="eyebrow mb-4 inline-block text-muted">Onde estamos</span>
            <CinemaTitulo as="h2" className="font-display text-fluid-xl tracking-tight text-foreground mb-6" atraso={120}>Venha treinar com a gente</CinemaTitulo>
            <p data-cn="subir" data-cn-delay="180" className="text-lg text-muted-foreground leading-relaxed">{ENDERECO}</p>
            <div data-cn="subir" data-cn-delay="300" className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className="rounded-none px-8 font-bold">
                <a href={ROTA_MAPS} target="_blank" rel="noreferrer">Como chegar</a>
              </Button>
              <Button asChild size="lg" variant="outline" className="rounded-none px-8 font-bold border-muted text-foreground hover:bg-surface">
                <a href={LINK_MAPS} target="_blank" rel="noreferrer">Ver no Google Maps</a>
              </Button>
            </div>
          </div>
          <div data-cn="cortina" className="aspect-[4/3] w-full overflow-hidden border border-border/20 bg-surface lg:aspect-[16/10]">
            <iframe
              title="Mapa: Progressive Jiu-Jitsu"
              src={MAPA_EMBED}
              className="h-full w-full border-0"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer data-cn="subir" className="bg-background border-t border-border/10 py-20 px-6">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row justify-between items-center gap-12 text-center md:text-left">
          <Logo variant="light" />
          <div className="flex flex-wrap justify-center gap-8 sm:gap-12 text-xs sm:text-sm text-muted-foreground uppercase tracking-widest font-bold">
            <Link to="/loja" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">+Progressive Shop</Link>
            <Link to="/cronometro" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">Cronômetro</Link>
            <a href={INSTAGRAM} target="_blank" rel="noreferrer" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">Instagram</a>
            <a href={WHATSAPP} target="_blank" rel="noreferrer" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">WhatsApp</a>
            <a href="#localizacao" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">Localização</a>
          </div>
          <p className="text-[10px] sm:text-xs text-muted/50 max-w-[200px] md:max-w-none">© 2026 Progressive BJJ · Checkmat Brasil. Todos os direitos reservados.</p>
        </div>
      </footer>
    </div>
    </CinemaProvider>
  );
}