/**
 * IMPLEMENTAÇÃO — MATRÍCULA ADMINISTRATIVA + PAGAMENTO PRESENCIAL
 * PROGRESSIVE BJJ
 * 
 * OBJETIVO
 * 
 * Além da matrícula pública existente, criar um fluxo administrativo interno para que um administrador possa:
 * 
 * 1. Cadastrar um novo aluno.
 * 2. Cadastrar um responsável.
 * 3. Cadastrar um Kids.
 * 4. Escolher plano.
 * 5. Escolher turma.
 * 6. Registrar a forma de pagamento.
 * 7. Confirmar pagamento presencial.
 * 8. Ativar a matrícula.
 * 9. Criar/provisionar o acesso do aluno/responsável.
 * 10. Posteriormente cadastrar biometria facial pelo Admin.
 * 
 * IMPORTANTE:
 * 
 * NÃO ALTERAR O FLUXO PÚBLICO EXISTENTE.
 * 
 * O Wizard público deve continuar funcionando exatamente como está:
 * 
 * Matrícula pública
 * → Asaas
 * → confirmação
 * → webhook
 * → ativação.
 * 
 * O novo fluxo será EXCLUSIVAMENTE administrativo.
 * 
 * ==================================================
 * 1. ARQUITETURA
 * ==================================================
 * 
 * NÃO criar um segundo sistema financeiro.
 * 
 * Reutilizar:
 * 
 * - people;
 * - students;
 * - guardians;
 * - guardian_students;
 * - family_relationships;
 * - plans;
 * - plan_prices;
 * - enrollments;
 * - charges;
 * - payment_events;
 * - account provisioning;
 * - regras existentes de identidade.
 * 
 * O Admin deve utilizar a mesma fonte de verdade do sistema público.
 * 
 * ==================================================
 * 2. NOVA MATRÍCULA ADMIN
 * ==================================================
 * 
 * Criar uma ação:
 * 
 * "Nova Matrícula"
 * 
 * na Área Administrativa.
 * 
 * Fluxo:
 * 
 * Nova Matrícula
 * → Quem irá treinar?
 * → Adulto / Kids
 * → Dados
 * → Plano
 * → Turma
 * → Pagamento
 * → Confirmação
 * → Matrícula ativa.
 * 
 * Para Kids:
 * 
 * Responsável
 * → Criança
 * → plano
 * → turma
 * → pagamento
 * → ativação.
 * 
 * ==================================================
 * 3. IDENTIDADE
 * ==================================================
 * 
 * OBRIGATÓRIO reutilizar a arquitetura `people`.
 * 
 * Nunca criar student ou guardian sem `people_id`.
 * 
 * Adulto:
 * 
 * people
 * ↓
 * student
 * 
 * Adulto + responsável:
 * 
 * mesma people
 * ↓
 * student
 * +
 * guardian
 * 
 * Kids:
 * 
 * people responsável
 * ↓
 * guardian
 * ↓
 * guardian_students
 * ↓
 * people criança
 * ↓
 * student
 * 
 * Não duplicar pessoas existentes.
 * 
 * Reutilizar a camada de resolução de identidade já implementada.
 * 
 * ==================================================
 * 4. PLANO E PREÇO
 * ==================================================
 * 
 * O Admin NÃO pode digitar livremente o preço da matrícula.
 * 
 * O preço deve vir das mesmas tabelas utilizadas pelo fluxo público:
 * 
 * plans
 * plan_prices
 * 
 * O servidor deve ser a autoridade do valor.
 * 
 * Se houver desconto administrativo no futuro, criar mecanismo explícito de desconto com auditoria.
 * 
 * Não permitir alterar preço simplesmente pelo frontend.
 * 
 * ==================================================
 * 5. FORMAS DE PAGAMENTO
 * ==================================================
 * 
 * Criar seleção:
 * 
 * FORMA DE PAGAMENTO
 * 
 * [PIX]
 * [CARTÃO]
 * [DINHEIRO]
 * [DÉBITO]
 * [TRANSFERÊNCIA]
 * 
 * Deixar a arquitetura preparada para outras formas futuramente.
 * 
 * ==================================================
 * 6. PAGAMENTO ONLINE
 * ==================================================
 * 
 * PIX e cartão podem continuar utilizando Asaas quando essa for a opção escolhida.
 * 
 * Não duplicar a integração.
 * 
 * Fluxo:
 * 
 * Admin
 * → seleciona PIX/cartão
 * → sistema cria cobrança Asaas
 * → aguarda confirmação
 * → webhook
 * → ativa matrícula.
 * 
 * Não ativar antes da confirmação quando o pagamento depender do Asaas.
 * 
 * ==================================================
 * 7. PAGAMENTO EM DINHEIRO
 * ==================================================
 * 
 * Criar fluxo específico:
 * 
 * Admin
 * → forma = DINHEIRO
 * → valor
 * → confirmar recebimento
 * → registrar charge como PAGA
 * → ativar matrícula.
 * 
 * O pagamento em dinheiro NÃO deve depender do Asaas.
 * 
 * Não criar uma cobrança Asaas falsa.
 * 
 * Registrar internamente:
 * 
 * - student_id;
 * - enrollment_id;
 * - valor;
 * - payment_method = cash;
 * - status = paid;
 * - paid_at;
 * - received_by / created_by;
 * - origem = admin;
 * - observação opcional.
 * 
 * Se a estrutura atual de `charges` já possuir campos equivalentes, reutilizá-los.
 * 
 * Antes de criar qualquer coluna, auditar o schema existente.
 * 
 * ==================================================
 * 8. DÉBITO / TRANSFERÊNCIA
 * ==================================================
 * 
 * Seguir o mesmo conceito de pagamento manual:
 * 
 * payment_method
 * +
 * status
 * +
 * paid_at
 * +
 * created_by
 * 
 * Não simular webhook do Asaas.
 * 
 * O sistema deve distinguir claramente:
 * 
 * Pagamento via gateway
 * versus
 * Pagamento registrado manualmente.
 * 
 * ==================================================
 * 9. AUDITORIA FINANCEIRA
 * ==================================================
 * 
 * Toda confirmação manual deve registrar:
 * 
 * - quem recebeu;
 * - qual administrador confirmou;
 * - data/hora;
 * - aluno;
 * - matrícula;
 * - valor;
 * - método;
 * - observação.
 * 
 * Nunca permitir pagamento manual sem identificar o administrador responsável.
 * 
 * Se já existir mecanismo de auditoria, reutilizá-lo.
 * 
 * ==================================================
 * 10. ATIVAÇÃO
 * ==================================================
 * 
 * Depois que o Admin confirmar um pagamento manual:
 * 
 * student → ativo
 * enrollment → ativa
 * charge → pago
 * 
 * A ativação deve utilizar a mesma lógica central de ativação existente.
 * 
 * NÃO duplicar a lógica do webhook.
 * 
 * Criar/reutilizar uma função central:
 * 
 * activateEnrollmentAfterPayment(...)
 * 
 * que possa ser utilizada tanto por:
 * 
 * Webhook Asaas
 * quanto
 * Pagamento manual Admin.
 * 
 * IMPORTANTE:
 * 
 * Não chamar o webhook HTTP internamente apenas para reaproveitar código.
 * 
 * Extrair/reutilizar a lógica de negócio no servidor.
 * 
 * ==================================================
 * 11. PROVISIONAMENTO DE CONTA
 * ==================================================
 * 
 * Depois da matrícula estar efetivamente paga:
 * 
 * Adulto:
 * 
 * login = e-mail
 * senha inicial = CPF
 * 
 * Kids:
 * 
 * a conta pertence ao responsável.
 * 
 * O acesso do responsável deve ser provisionado conforme a arquitetura atual.
 * 
 * Não criar conta separada para a criança se o modelo atual não utilizar Auth próprio para Kids.
 * 
 * Manter:
 * 
 * must_change_password = true
 * 
 * quando aplicável.
 * 
 * O provisionamento deve continuar idempotente.
 * 
 * Se a conta já existir:
 * 
 * não criar outra.
 * 
 * ==================================================
 * 12. BIOMETRIA
 * ==================================================
 * 
 * Após ativação:
 * 
 * Admin poderá posteriormente entrar no cadastro do aluno e:
 * 
 * "Cadastrar Biometria Facial"
 * 
 * Essa etapa NÃO deve fazer parte obrigatória da matrícula.
 * 
 * Fluxo separado:
 * 
 * matrícula ativa
 * → Admin cadastra biometria
 * → consentimento
 * → facial_profile
 * → Terminal.
 * 
 * ==================================================
 * 13. FINANCEIRO ADMIN
 * ==================================================
 * 
 * Na Área Admin, permitir visualizar:
 * 
 * - valor;
 * - método;
 * - status;
 * - data;
 * - origem;
 * - administrador que registrou;
 * - Asaas payment ID, quando existir.
 * 
 * Exemplo:
 * 
 * | Pagamento | Valor | Método | Origem | Status |
 * |---|---:|---|---|---|
 * | Matrícula | R$ 150 | Dinheiro | Admin | Pago |
 * | Mensalidade | R$ 120 | PIX | Asaas | Pago |
 * 
 * ==================================================
 * 14. ÁREA DO ALUNO
 * ==================================================
 * 
 * O aluno deve enxergar o mesmo registro financeiro.
 * 
 * Não criar uma tabela financeira separada para o Admin.
 * 
 * Se o Admin registrar:
 * 
 * Dinheiro — R$ 150 — Pago
 * 
 * a Área do Aluno deve enxergar:
 * 
 * R$ 150 — Pago.
 * 
 * Respeitar as RLS existentes.
 * 
 * ==================================================
 * 15. COBRANÇAS FUTURAS
 * ==================================================
 * 
 * Não alterar a lógica atual de recorrência sem necessidade.
 * 
 * O pagamento presencial deve registrar corretamente a cobrança correspondente.
 * 
 * Se a matrícula tiver cobranças futuras:
 * 
 * não marcar automaticamente todas como pagas.
 * 
 * Somente a cobrança efetivamente recebida deve ser marcada como paga.
 * 
 * ==================================================
 * 16. CANCELAMENTO / ESTORNO
 * 
 * Para pagamento manual:
 * 
 * Criar posteriormente, se necessário:
 * 
 * "Estornar pagamento manual"
 * 
 * Mas NÃO implementar estorno nesta etapa se a estrutura atual não suportar isso adequadamente.
 * 
 * Não apagar charges.
 * 
 * Histórico financeiro nunca deve ser apagado.
 * 
 * ==================================================
 * 17. SEGURANÇA
 * 
 * Somente Admin autorizado pode:
 * 
 * - criar matrícula administrativa;
 * - confirmar pagamento manual;
 * - alterar status financeiro;
 * - registrar dinheiro;
 * - registrar transferência;
 * - registrar pagamento manual.
 * 
 * Validar tudo no servidor.
 * 
 * Nunca confiar apenas no frontend.
 * 
 * O Admin não pode:
 * 
 * - alterar student_id arbitrariamente;
 * - alterar people_id;
 * - escolher preço livremente;
 * - marcar pagamento de matrícula de outra forma sem autorização;
 * - ativar aluno sem matrícula válida.
 * 
 * ==================================================
 * 18. IDEMPOTÊNCIA
 * 
 * O Admin pode clicar duas vezes acidentalmente.
 * 
 * O sistema NÃO deve criar:
 * 
 * - duas matrículas;
 * - duas charges;
 * - duas ativações;
 * - duas contas Auth.
 * 
 * Criar/verificar chave idempotente adequada para a operação.
 * 
 * ==================================================
 * 19. ASAAS
 * 
 * NÃO modificar:
 * 
 * - API Asaas;
 * - secrets;
 * - webhook;
 * - PAYMENT_RECEIVED;
 * - PAYMENT_CONFIRMED;
 * - payment_events.
 * 
 * A integração pública continua intacta.
 * 
 * O pagamento manual é uma segunda origem legítima de pagamento, não uma simulação do Asaas.
 * 
 * ==================================================
 * 20. TESTES OBRIGATÓRIOS
 * 
 * TESTE A
 * Admin cria matrícula Adulto + dinheiro.
 * 
 * Resultado esperado:
 * 
 * student criado
 * → enrollment criada
 * → charge paga
 * → student ativo
 * → acesso provisionado.
 * 
 * TESTE B
 * Admin cria Kids + dinheiro.
 * 
 * Resultado:
 * 
 * guardian
 * → child
 * → guardian_students
 * → enrollment
 * → charge paga
 * → child ativo.
 * 
 * TESTE C
 * Admin registra PIX.
 * 
 * Resultado:
 * 
 * Asaas
 * → webhook
 * → pagamento confirmado
 * → ativação.
 * 
 * TESTE D
 * Admin registra cartão.
 * 
 * Resultado:
 * 
 * Asaas
 * → webhook
 * → ativação.
 * 
 * TESTE E
 * Admin tenta confirmar dinheiro duas vezes.
 * 
 * Resultado:
 * 
 * não criar duplicidade.
 * 
 * TESTE F
 * Aluno já possui conta.
 * 
 * Resultado:
 * 
 * não criar segunda conta.
 * 
 * TESTE G
 * Pessoa já existe.
 * 
 * Resultado:
 * 
 * reutilizar people.
 * 
 * TESTE H
 * Responsável já é aluno.
 * 
 * Resultado:
 * 
 * mesma people.
 * 
 * TESTE I
 * Dois filhos.
 * 
 * Resultado:
 * 
 * mesmo guardian, dois students.
 * 
 * TESTE J
 * Admin não autorizado tenta registrar pagamento manual.
 * 
 * Resultado:
 * 
 * bloqueado no servidor.
 * 
 * ==================================================
 * 21. AUDITORIA ANTES DA IMPLEMENTAÇÃO
 * ==================================================
 * 
 * Antes de alterar qualquer arquivo:
 * 
 * fazer auditoria READ-ONLY de:
 * 
 * - charges;
 * - enrollments;
 * - payment_events;
 * - account provisioning;
 * - enrollment-persist.server.ts;
 * - enrollment.functions.ts;
 * - Asaas;
 * - webhook;
 * - RLS;
 * - área Admin;
 * - área Aluno.
 * 
 * Identificar se `charges` já suporta:
 * 
 * - dinheiro;
 * - cartão;
 * - PIX;
 * - débito;
 * - transferência;
 * - origem;
 * - created_by.
 * 
 * Se suportar, reutilizar.
 * 
 * Se não suportar, apresentar exatamente quais campos seriam necessários ANTES de criar migration.
 * 
 * ==================================================
 * 22. LANDING PAGE
 * ==================================================
 * 
 * NÃO ALTERAR:
 * 
 * src/routes/index.tsx
 * 
 * A Landing Page permanece congelada.
 * 
 * ==================================================
 * 23. RELATÓRIO FINAL
 * ==================================================
 * 
 * Ao terminar apresentar:
 * 
 * 1. Arquivos alterados.
 * 2. Migrations.
 * 3. Novo fluxo Admin.
 * 4. Fluxo Adulto.
 * 5. Fluxo Kids.
 * 6. Pagamento em dinheiro.
 * 7. PIX.
 * 8. Kartão.
 * 9. Débito.
 * 10. Transferência.
 * 11. Asaas.
 * 12. Webhook.
 * 13. Ativação.
 * 14. Provisionamento.
 * 15. Área Admin.
 * 16. Área Aluno.
 * 17. Identidade people.
 * 18. Idempotência.
 * 19. RLS.
 * 20. Auditoria financeira.
 * 21. Testes.
 * 22. P0/P1/P2/P3.
 * 23. Pontas soltas.
 * 24. Confirmação de que a matrícula pública não foi alterada.
 * 25. Confirmação de que a Landing Page não foi alterada.
 * 
 * IMPORTANTE:
 * 
 * PRIMEIRO AUDITAR.
 * 
 * DEPOIS IMPLEMENTAR SOMENTE O NECESSÁRIO.
 * 
 * Não criar uma segunda arquitetura financeira.
 * 
 * O objetivo é fazer o Admin ser capaz de realizar a mesma operação de matrícula que o cliente realiza sozinho, mas permitindo pagamento presencial e registro financeiro correto.

 * 15. Confirmação explícita de que o Wizard de matrícula NÃO foi alterado.
 * 16. Confirmação explícita de que a Landing Page NÃO foi alterada.
 * 
 * IMPORTANTE:
 * 
 * A matrícula continua exatamente como está.
 * 
 * A biometria é cadastrada posteriormente pelo Admin.
 * 
 * NÃO adicionar nenhuma etapa biométrica ao cadastro público.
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