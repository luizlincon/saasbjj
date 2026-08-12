/**
 * FASE ASAAS — PÓS-CONFIGURAÇÃO DOS SECRETS
 * 
 * Os Secrets de produção foram cadastrados no ambiente do projeto.
 * 
 * Faça agora uma AUDITORIA READ-ONLY para confirmar a configuração.
 * 
 * NÃO altere código.
 * NÃO altere banco.
 * NÃO crie cobrança.
 * NÃO faça pagamento.
 * NÃO altere Landing Page.
 * NÃO exponha os valores dos Secrets.
 * 
 * Verifique exclusivamente:
 * 
 * 1. ASAAS_API_KEY
 * - Confirmar que o Secret existe.
 * - Confirmar que está disponível somente server-side.
 * - NÃO mostrar o valor.
 * - Fazer uma chamada segura e não destrutiva à API do Asaas para confirmar autenticação, caso isso seja tecnicamente possível.
 * 
 * 2. ASAAS_WEBHOOK_TOKEN
 * - Confirmar que o Secret existe.
 * - NÃO mostrar o valor.
 * - Confirmar que o webhook exige o header:
 *   asaas-access-token
 * 
 * 3. WEBHOOK
 * Endpoint:
 * 
 * https://appprogressive.lovable.app/api/public/asaas-webhook
 * 
 * Validar:
 * 
 * - requisição sem token → deve ser rejeitada;
 * - token inválido → deve ser rejeitado;
 * - token correto → deve passar pela autenticação;
 * - evento duplicado → deve continuar protegido pela idempotência de payment_events.
 * 
 * Não utilize um evento de pagamento real para fazer esses testes.
 * 
 * 4. ASAAS
 * Confirmar que o ambiente utilizado é PRODUÇÃO:
 * 
 * https://www.asaas.com/api/v3
 * 
 * Confirmar que não existe nenhuma referência acidental ao ambiente sandbox/teste.
 * 
 * 5. SEGURANÇA
 * Pesquisar no projeto inteiro por:
 * 
 * - ASAAS_API_KEY
 * - ASAAS_WEBHOOK_TOKEN
 * - VITE_ASAAS
 * - access_token hardcoded
 * - API key hardcoded
 * 
 * Garantir que nenhum valor secreto esteja no código ou frontend.
 * 
 * 6. FLUXO FINANCEIRO
 * 
 * Somente por inspeção de código, confirmar a cadeia:
 * 
 * Matrícula
 * → resolução de People
 * → Student
 * → Enrollment
 * → Customer Asaas
 * → Charge
 * → Webhook
 * → payment_events
 * → atualização da charge
 * → ativação do enrollment/student
 * → provisionamento da conta
 * → login do aluno.
 * 
 * Não executar a cadeia real ainda.
 * 
 * 7. RELATÓRIO FINAL
 * 
 * Retornar:
 * 
 * ASAAS_API_KEY: OK/FALTA
 * ASAAS_WEBHOOK_TOKEN: OK/FALTA
 * API PRODUÇÃO: OK/ERRO
 * Autenticação API: OK/ERRO
 * Webhook URL: OK/ERRO
 * Webhook sem token: BLOQUEADO/ERRO
 * Webhook token inválido: BLOQUEADO/ERRO
 * Idempotência: OK/ERRO
 * Frontend expõe Secrets: SIM/NÃO
 * Ambiente Sandbox utilizado: SIM/NÃO
 * Ambiente Produção: OK/ERRO
 * Fluxo Matrícula → Asaas: OK/ERRO
 * Fluxo Webhook → Ativação: OK/ERRO
 * Provisionamento: OK/ERRO
 * 
 * Classificar:
 * 
 * P0
 * P1
 * P2
 * P3
 * 
 * PARE após o relatório.
 * 
 * NÃO crie cobrança real até receber autorização explícita.
 */
import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-accent selection:text-accent-foreground">
      {/* Navigation */}
      <nav className="fixed top-0 z-50 w-full border-b border-border/10 bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 h-20">
          <Logo variant="light" />
          <div className="hidden items-center gap-8 md:flex">
            <a href="#planos" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Planos</a>
            <Link to="/auth" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">Acesso Restrito</Link>
            <Button asChild variant="default" className="rounded-none px-8">
              <Link to="/matricula" search={{ plano: "" }}>Matricule-se</Link>
            </Button>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative flex min-h-[90svh] flex-col items-center justify-center px-6 pt-24 text-center overflow-hidden bg-grid">
        <div className="relative z-10 w-full max-w-6xl animate-in fade-in slide-in-from-bottom-8 duration-1000">
          <span className="eyebrow mb-6 inline-block text-muted">Checkmat Brasil</span>
          <h1 className="font-display text-fluid-hero tracking-tight leading-[0.85] text-foreground mb-8 text-balance">
            PROGRESSIVE
          </h1>
          <p className="mx-auto max-w-2xl text-fluid-lg text-muted-foreground leading-relaxed mb-12 text-balance px-4">
            Jiu-Jitsu para quem busca evolução. Treino. Disciplina. Técnica. Excelência editorial no tatame.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-6 px-4">
            <Button asChild size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold w-full sm:w-auto min-w-[200px] min-h-[44px]">
              <Link to="/matricula" search={{ plano: "" }}>CONHEÇA A PROGRESSIVE</Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="h-14 sm:h-16 rounded-none px-10 text-base font-bold border-muted text-foreground hover:bg-surface w-full sm:w-auto min-w-[200px] min-h-[44px]">
              <Link to="/matricula" search={{ plano: "" }}>QUERO ME MATRICULAR</Link>
            </Button>
          </div>
        </div>
        
        {/* Subtle decorative element */}
        <div className="absolute bottom-0 left-0 right-0 h-32 md:h-64 bg-gradient-to-t from-background to-transparent pointer-events-none" />
      </section>

      {/* Plans Section */}
      <section id="planos" className="bg-surface py-20 md:py-32 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl">
          <div className="mb-16 md:mb-20 text-center px-4">
            <span className="eyebrow text-muted-foreground mb-4 inline-block">Nossos Planos</span>
            <h2 className="font-display text-fluid-3xl text-foreground text-balance">Escolha sua jornada</h2>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-6 xl:gap-8 items-stretch">
            {/* Guerreiro */}
            <div className="group border border-border/20 bg-background p-8 sm:p-10 transition-all hover:border-accent flex flex-col h-full">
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
            <div className="group border border-accent bg-accent p-8 sm:p-10 text-accent-foreground shadow-2xl relative z-10 flex flex-col h-full lg:scale-105">
              <div className="absolute top-0 right-0 p-4">
                <span className="text-[10px] font-bold uppercase tracking-widest">Mais Procurado</span>
              </div>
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
            <div className="group border border-border/20 bg-background p-8 sm:p-10 transition-all hover:border-accent flex flex-col h-full">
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

      {/* Footer */}
      <footer className="bg-background border-t border-border/10 py-20 px-6">
        <div className="mx-auto max-w-7xl flex flex-col md:flex-row justify-between items-center gap-12 text-center md:text-left">
          <Logo variant="light" />
          <div className="flex flex-wrap justify-center gap-8 sm:gap-12 text-xs sm:text-sm text-muted-foreground uppercase tracking-widest font-bold">
            <a href="#" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">Instagram</a>
            <a href="#" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">WhatsApp</a>
            <a href="#" className="hover:text-foreground transition-colors min-h-[44px] flex items-center">Localização</a>
          </div>
          <p className="text-[10px] sm:text-xs text-muted/50 max-w-[200px] md:max-w-none">© 2026 Progressive BJJ · Checkmat Brasil. Todos os direitos reservados.</p>
        </div>
      </footer>
    </div>
  );
}