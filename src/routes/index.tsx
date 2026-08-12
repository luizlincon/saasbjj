/**
 * CONFIGURAÇÃO ASAAS — CREDENCIAIS E WEBHOOK
 * 
 * Quero concluir a configuração do Asaas em PRODUÇÃO.
 * 
 * IMPORTANTE:
 * - NÃO me peça para enviar API Key ou Webhook Token pelo chat.
 * - NÃO exponha nenhum Secret em logs, frontend, console ou respostas.
 * - NÃO altere a Landing Page /src/routes/index.tsx.
 * - NÃO altere regras de identidade, matrícula, biometria ou frequência.
 * - Trabalhe somente na integração financeira Asaas.
 * 
 * ETAPA 1 — SECRETS
 * 
 * Verifique se existem no ambiente do projeto:
 * 
 * ASAAS_API_KEY
 * ASAAS_WEBHOOK_TOKEN
 * 
 * Se algum estiver ausente, interrompa a configuração e informe exatamente qual Secret está faltando.
 * 
 * Não crie valores fictícios e não use credenciais TEST.
 * 
 * Depois que os Secrets existirem, valide apenas a presença deles, nunca mostre seus valores.
 * 
 * ETAPA 2 — ASAAS PRODUÇÃO
 * 
 * Confirmar que o cliente Asaas utiliza:
 * 
 * https://www.asaas.com/api/v3
 * 
 * e que a API Key é utilizada exclusivamente server-side.
 * 
 * Confirmar que não existe:
 * - VITE_ASAAS_API_KEY
 * - API Key hardcoded
 * - Token hardcoded
 * - qualquer exposição das credenciais no frontend.
 * 
 * ETAPA 3 — WEBHOOK
 * 
 * Confirmar que a rota pública existente é:
 * 
 * /api/public/asaas-webhook
 * 
 * e que ela:
 * 
 * 1. recebe eventos do Asaas;
 * 2. valida o header asaas-access-token contra ASAAS_WEBHOOK_TOKEN;
 * 3. rejeita token inválido;
 * 4. registra o evento de forma idempotente;
 * 5. utiliza payment_events para impedir processamento duplicado;
 * 6. localiza a charge/enrollment/student corretos;
 * 7. atualiza o pagamento;
 * 8. ativa a matrícula somente quando o evento financeiro correspondente confirmar o pagamento;
 * 9. dispara o provisionamento da conta somente após confirmação do pagamento;
 * 10. nunca cria uma segunda conta em caso de webhook duplicado.
 * 
 * ETAPA 4 — CONFIGURAÇÃO NO ASAAS
 * 
 * Não invente nem suponha uma URL.
 * 
 * Identifique a URL pública real do projeto para o endpoint:
 * 
 * /api/public/asaas-webhook
 * 
 * Informe a URL completa que deverá ser cadastrada no painel do Asaas.
 * 
 * Depois informe quais eventos o sistema realmente suporta atualmente e compare com os eventos utilizados pelo código.
 * 
 * NÃO faça alterações no banco sem necessidade.
 * 
 * ETAPA 5 — TESTE SEGURO
 * 
 * Antes de criar uma cobrança real:
 * 
 * 1. testar a disponibilidade do endpoint do webhook;
 * 2. validar que requisições sem token são rejeitadas;
 * 3. validar que token inválido é rejeitado;
 * 4. validar que o processamento idempotente está funcionando;
 * 5. validar que nenhum Secret aparece na resposta;
 * 6. validar que a criação de Customer e Payment utiliza o Asaas server-side.
 * 
 * NÃO realizar cobrança real ainda.
 * 
 * NÃO alterar nenhum dado real de aluno.
 * 
 * NÃO simular pagamento como se estivesse confirmado.
 * 
 * Ao final, entregar um relatório:
 * 
 * - Secrets: OK/FALTA
 * - API Asaas: OK/ERRO
 * - Endpoint: URL
 * - Webhook: OK/ERRO
 * - Autenticação: OK/ERRO
 * - Idempotência: OK/ERRO
 * - Customer: OK/ERRO
 * - Payment: OK/ERRO
 * - Provisionamento: OK/ERRO
 * - Dados expostos: SIM/NÃO
 * - Pronto para teste real: SIM/NÃO
 * 
 * PARE após o relatório e aguarde minha autorização antes de qualquer cobrança real.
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