/**
 * AUDITORIA + PREPARAÇÃO — FOTO DE CADASTRO + RECONHECIMENTO FACIAL
 * 
 * Quero integrar a captura de foto ao fluxo de matrícula do Progressive BJJ, aproveitando a captura para preparar o reconhecimento facial do aluno, sem quebrar o sistema de biometria já existente.
 * 
 * IMPORTANTE:
 * 
 * MODO INICIAL: READ-ONLY.
 * 
 * NÃO alterar código nesta primeira etapa.
 * NÃO alterar banco.
 * NÃO criar migration.
 * NÃO alterar Landing Page.
 * NÃO alterar Asaas.
 * NÃO alterar Webhook.
 * NÃO alterar regras financeiras.
 * NÃO alterar frequência.
 * NÃO alterar o fluxo de matrícula.
 * 
 * Primeiro faça uma auditoria completa do sistema atual de foto e biometria.
 * 
 * OBJETIVO DA FUTURA IMPLEMENTAÇÃO
 * 
 * Durante a matrícula:
 * 
 * Aluno/Responsável
 * ↓
 * Dados cadastrais
 * ↓
 * Foto do aluno
 * ↓
 * Consentimento específico de reconhecimento facial
 * ↓
 * Pagamento
 * ↓
 * Webhook confirma pagamento
 * ↓
 * Aluno fica ativo
 * ↓
 * Perfil facial é preparado/ativado
 * ↓
 * Terminal utiliza o perfil facial para reconhecimento
 * ↓
 * Reconhecimento
 * ↓
 * Attendance
 * ↓
 * Área do Aluno/Admin
 * 
 * REGRA IMPORTANTE
 * 
 * A foto de cadastro e a biometria NÃO devem ser consideradas exatamente a mesma coisa.
 * 
 * A foto deve servir como:
 * 
 * - avatar/foto do aluno;
 * - identificação visual no Admin;
 * - identificação visual na Área do Aluno.
 * 
 * O reconhecimento facial deve continuar utilizando o mecanismo biométrico já existente.
 * 
 * A captura da foto pode ser reutilizada como fonte para o processamento facial, desde que a qualidade seja suficiente e exista consentimento específico.
 * 
 * AUDITORIA READ-ONLY
 * 
 * Mapear:
 * 
 * 1. Onde a foto do aluno atualmente é armazenada.
 * 2. Se existe avatar_url em profiles.
 * 3. Se existe campo de foto em students.
 * 4. Onde estão armazenados os facial_profiles.
 * 5. Onde estão os facial_consents.
 * 6. Qual função cria o facial profile.
 * 7. Qual função gera o embedding.
 * 8. Qual função realiza o reconhecimento.
 * 9. Qual componente usa a câmera.
 * 10. Qual componente é utilizado pelo terminal.
 * 11. Como o student_id é associado ao facial_profile.
 * 12. Como o reconhecimento gera attendance.
 * 13. Se o reconhecimento funciona apenas para students ativos.
 * 14. Se inadimplentes podem ser reconhecidos.
 * 15. Como o timezone America/Sao_Paulo é utilizado.
 * 16. Se existe alguma imagem ou embedding armazenado no frontend.
 * 17. Se existem mocks ou dados falsos de biometria.
 * 18. Se existe RLS protegendo os dados biométricos.
 * 19. Se o consentimento biométrico é obrigatório antes do processamento.
 * 20. Se o perfil facial pode ser criado antes do pagamento.
 * 
 * IDENTIDADE
 * 
 * Confirmar que o perfil facial continua vinculado:
 * 
 * facial_profiles.student_id
 *         ↓
 * students.people_id
 *         ↓
 * people
 * 
 * Não criar facial_profile diretamente ligado a people.
 * 
 * A biometria pertence ao papel STUDENT.
 * 
 * FOTO
 * 
 * Definir na auditoria:
 * 
 * PHOTO
 * - finalidade: identificação visual/avatar.
 * 
 * FACIAL PROFILE
 * - finalidade: reconhecimento biométrico.
 * 
 * Não misturar os dois conceitos no banco.
 * 
 * KIDS
 * 
 * No fluxo Kids:
 * 
 * - A foto deve pertencer ao CHILD/STUDENT.
 * - Nunca utilizar a foto do responsável como foto do filho.
 * - O perfil facial deve utilizar o student_id da criança.
 * - O responsável controla o consentimento.
 * - O responsável não deve ser confundido com o aluno.
 * 
 * ADULTO
 * 
 * No fluxo Adulto:
 * 
 * - A foto pertence ao próprio aluno.
 * - O aluno fornece o consentimento biométrico.
 * - O perfil facial fica vinculado ao student_id.
 * 
 * CONSENTIMENTO
 * 
 * Verificar se o sistema atual possui:
 * 
 * facial_consents
 * 
 * e como registra:
 * 
 * - student_id
 * - consentimento
 * - timestamp
 * - IP
 * - User Agent
 * 
 * Não remover os registros existentes.
 * 
 * Não criar biometria sem consentimento.
 * 
 * PAGAMENTO
 * 
 * Avaliar se é melhor:
 * 
 * A) capturar foto durante matrícula e armazenar somente foto;
 * 
 * B) gerar o perfil facial somente após pagamento confirmado;
 * 
 * C) gerar embedding antecipadamente, mas deixar o perfil biométrico inativo até pagamento.
 * 
 * RECOMENDAÇÃO:
 * 
 * Preferir B ou C conforme a arquitetura existente, evitando que um cadastro abandonado gere biometria ativa.
 * 
 * ATIVAÇÃO
 * 
 * O reconhecimento facial somente deve permitir presença quando:
 * 
 * student.status permite treino
 * +
 * facial_profile ativo
 * +
 * consentimento válido
 * +
 * regras de frequência atendidas
 * +
 * turma/horário válido.
 * 
 * NÃO alterar essas regras durante a auditoria.
 * 
 * SEGURANÇA
 * 
 * Verificar:
 * 
 * - imagem protegida por RLS;
 * - embedding protegido por RLS;
 * - acesso administrativo controlado;
 * - aluno só acessa sua própria foto;
 * - responsável acessa seus filhos conforme vínculo;
 * - nenhuma biometria enviada para frontend sem necessidade;
 * - nenhum embedding exposto em logs;
 * - nenhuma imagem/embedding armazenado em local público sem proteção.
 * 
 * RELATÓRIO FINAL
 * 
 * Entregar:
 * 
 * 1. Como a foto funciona hoje.
 * 2. Como a biometria funciona hoje.
 * 3. Onde estão foto, consentimento e facial_profile.
 * 4. Se a captura atual pode ser reutilizada.
 * 5. Qual função deve receber a foto.
 * 6. Qual função deve gerar o facial_profile.
 * 7. Quando o perfil deve ser ativado.
 * 8. Como Adulto funciona.
 * 9. Como Kids funciona.
 * 10. Como o responsável fornece consentimento.
 * 11. Como o student_id permanece como âncora biométrica.
 * 12. Riscos encontrados.
 * 13. P0/P1/P2/P3.
 * 14. Arquivos que precisarão ser alterados FUTURAMENTE.
 * 15. Migrations necessárias FUTURAMENTE.
 * 16. Fluxo recomendado completo.
 * 
 * IMPORTANTE:
 * 
 * Não implementar nada agora.
 * 
 * Não alterar banco.
 * 
 * Não alterar código.
 * 
 * Não alterar Landing Page.
 * 
 * PARE APÓS O RELATÓRIO.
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