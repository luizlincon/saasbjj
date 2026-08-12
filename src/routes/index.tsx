/**
 * AUDITORIA FORENSE PÓS-IMPLEMENTAÇÃO — MATRÍCULA ADMIN + FINANCEIRO
 * PROGRESSIVE BJJ
 * 
 * MODO ESTRITAMENTE READ-ONLY.
 * 
 * NÃO ALTERAR CÓDIGO.
 * NÃO ALTERAR BANCO.
 * NÃO CRIAR MIGRATION.
 * NÃO EXECUTAR INSERT.
 * NÃO EXECUTAR UPDATE.
 * NÃO EXECUTAR DELETE.
 * NÃO ALTERAR RLS.
 * NÃO ALTERAR SECRETS.
 * NÃO ALTERAR ASAAS.
 * NÃO ALTERAR WEBHOOK.
 * NÃO ALTERAR LANDING PAGE.
 * 
 * Apenas inspecionar código, schema, RLS, funções, rotas e dados através de leitura/SELECT/information_schema/pg_catalog.
 * 
 * OBJETIVO
 * 
 * Auditar se a implementação da:
 * 
 * "Matrícula Administrativa + Pagamento Presencial"
 * 
 * realmente conversa corretamente com:
 * 
 * 1. Identidade central people
 * 2. Students
 * 3. Guardians
 * 4. Guardian_students
 * 5. Family_relationships
 * 6. Enrollments
 * 7. Charges
 * 8. Payment_events
 * 9. Asaas
 * 10. Webhook
 * 11. Provisionamento Auth
 * 12. Área Admin
 * 13. Área Aluno
 * 14. Biometria
 * 15. Frequência
 * 16. RLS
 * 17. Idempotência
 * 
 * O fluxo público de matrícula deve permanecer exatamente como estava.
 * 
 * ==================================================
 * 1. IDENTIDADE
 * ==================================================
 * 
 * Verificar:
 * 
 * people
 * → student
 * → guardian
 * → guardian_students
 * → family_relationships
 * 
 * Confirmar:
 * 
 * - nenhum student sem people_id;
 * - nenhum guardian sem people_id;
 * - UNIQUE people_id em student;
 * - UNIQUE people_id em guardian;
 * - UNIQUE people.user_id;
 * - CPF consistente;
 * - responsável que também é aluno utiliza a mesma people;
 * - múltiplos filhos utilizam o mesmo guardian;
 * - filhos possuem people próprias.
 * 
 * Verificar se a nova matrícula Admin utiliza exatamente o mesmo motor de identidade já existente.
 * 
 * NÃO aceitar uma segunda lógica paralela de identidade.
 * 
 * ==================================================
 * 2. MATRÍCULA ADMINISTRATIVA
 * ==================================================
 * 
 * Auditar:
 * 
 * src/services/admin-enrollment.functions.ts
 * 
 * e
 * 
 * src/routes/_authenticated/_staff.matricula-nova.tsx
 * 
 * Confirmar:
 * 
 * - somente usuário autorizado consegue acessar;
 * - autorização também é validada no servidor;
 * - frontend não possui autoridade para preço;
 * - frontend não possui autoridade para people_id;
 * - frontend não pode escolher student_id arbitrariamente;
 * - plano é validado no servidor;
 * - preço vem de plans/plan_prices;
 * - turma é validada;
 * - student/enrollment/charge são criados corretamente.
 * 
 * ==================================================
 * 3. PAGAMENTO MANUAL
 * ==================================================
 * 
 * Auditar o novo modelo de charges.
 * 
 * Verificar:
 * 
 * origin
 * created_by
 * notes
 * payment_method
 * status
 * paid_at
 * 
 * Confirmar que:
 * 
 * DINHEIRO
 * → charge
 * → paid
 * → matrícula ativa
 * 
 * DÉBITO
 * → charge
 * → paid
 * → matrícula ativa
 * 
 * TRANSFERÊNCIA
 * → charge
 * → paid
 * → matrícula ativa
 * 
 * Não permitir que pagamento manual seja tratado como evento Asaas.
 * 
 * Confirmar que pagamento manual NÃO cria falso payment_event do Asaas.
 * 
 * ==================================================
 * 4. PIX / CARTÃO ADMIN
 * ==================================================
 * 
 * Confirmar que:
 * 
 * Admin → PIX
 * → Asaas
 * → charge
 * → webhook
 * → activation
 * 
 * Admin → cartão
 * → Asaas
 * → charge
 * → webhook
 * → activation
 * 
 * Não ativar antecipadamente quando o pagamento depender de confirmação do Asaas.
 * 
 * Verificar se o fluxo utiliza exatamente o mesmo AsaasClient existente.
 * 
 * ==================================================
 * 5. ATIVAÇÃO CENTRALIZADA
 * ==================================================
 * 
 * Auditar:
 * 
 * src/services/enrollment-activation.server.ts
 * 
 * Confirmar que essa função é realmente a fonte única da ativação.
 * 
 * Verificar se:
 * 
 * Webhook Asaas
 * e
 * Pagamento manual Admin
 * 
 * utilizam a mesma lógica de ativação.
 * 
 * Confirmar:
 * 
 * charge → paid
 * enrollment → active
 * student → active
 * provisionAccessForStudent
 * 
 * sem duplicação de regras.
 * 
 * IMPORTANTE:
 * 
 * Detectar qualquer situação em que o Admin consiga ativar aluno sem charge/enrollment válida.
 * 
 * ==================================================
 * 6. PROVISIONAMENTO AUTH
 * ==================================================
 * 
 * Auditar:
 * 
 * src/lib/account-provisioning.server.ts
 * 
 * Confirmar:
 * 
 * login = email
 * senha inicial = CPF normalizado
 * must_change_password = true
 * 
 * Verificar:
 * 
 * - conta já existente;
 * - conta inexistente;
 * - retentativa;
 * - CPF inválido;
 * - email duplicado;
 * - provisionamento Kids;
 * - responsável já possui conta;
 * - responsável já é aluno.
 * 
 * Confirmar que nunca sejam criadas duas contas Auth para a mesma pessoa.
 * 
 * ==================================================
 * 7. FINANCEIRO ADMIN × ALUNO
 * ==================================================
 * 
 * CRÍTICO.
 * 
 * Verificar se a Área Admin e Área Aluno consultam a MESMA charge.
 * 
 * Criar matriz:
 * 
 * Dado | Banco | Admin | Aluno | Fonte única | Status
 * 
 * Testar conceitualmente:
 * 
 * Pagamento dinheiro
 * → Admin vê Pago
 * → Aluno vê Pago
 * 
 * Pagamento PIX
 * → Admin vê Pago após webhook
 * → Aluno vê Pago após webhook
 * 
 * Pagamento pendente
 * → Admin vê Pendente
 * → Aluno vê Pendente
 * 
 * Não pode existir "financeiro Admin" separado do financeiro do aluno.
 * 
 * ==================================================
 * 8. CHARGES
 * ==================================================
 * 
 * Auditar todas as colunas atuais de charges.
 * 
 * Verificar:
 * 
 * - FKs;
 * - enums;
 * - constraints;
 * - indexes;
 * - status;
 * - payment_method;
 * - origin;
 * - created_by;
 * - notes;
 * - paid_at;
 * - asaas_payment_id.
 * 
 * Verificar se a migration introduziu algum risco.
 * 
 * Especialmente:
 * 
 * created_by deve apontar corretamente para o administrador responsável, caso seja FK.
 * 
 * origin não pode aceitar valores arbitrários perigosos.
 * 
 * payment_method deve aceitar somente valores válidos.
 * 
 * ==================================================
 * 9. ASAAS
 * ==================================================
 * 
 * NÃO alterar secrets.
 * 
 * Apenas verificar:
 * 
 * ASAAS_API_KEY presente no runtime.
 * ASAAS_WEBHOOK_TOKEN presente no runtime.
 * 
 * Confirmar que:
 * 
 * - API Key somente server-side;
 * - webhook token somente server-side;
 * - nenhum segredo no frontend;
 * - nenhuma chave hardcoded.
 * 
 * ==================================================
 * 10. WEBHOOK
 * ==================================================
 * 
 * Auditar:
 * 
 * src/routes/api/public/asaas-webhook.ts
 * 
 * Confirmar:
 * 
 * PAYMENT_RECEIVED
 * PAYMENT_CONFIRMED
 * PAYMENT_OVERDUE
 * PAYMENT_DELETED
 * PAYMENT_REFUNDED
 * 
 * Verificar exatamente o que cada evento faz.
 * 
 * Especialmente:
 * 
 * REFUNDED
 * 
 * Não assumir que está correto.
 * 
 * Verificar se:
 * 
 * charge
 * enrollment
 * student
 * access
 * 
 * entram no estado correto após estorno.
 * 
 * ==================================================
 * 11. IDEMPOTÊNCIA
 * ==================================================
 * 
 * Testar logicamente:
 * 
 * A) dois cliques no botão "Confirmar dinheiro"
 * 
 * Resultado:
 * uma única charge.
 * 
 * B) dois webhooks iguais
 * 
 * Resultado:
 * um único payment_event.
 * 
 * C) webhook + processamento concorrente
 * 
 * Resultado:
 * não duplicar ativação.
 * 
 * D) Admin abre duas abas
 * 
 * Resultado:
 * não criar duas matrículas.
 * 
 * E) retry de provisionamento
 * 
 * Resultado:
 * uma única conta Auth.
 * 
 * ==================================================
 * 12. RLS
 * ==================================================
 * 
 * Auditar RLS de:
 * 
 * charges
 * enrollments
 * students
 * guardians
 * people
 * payment_events
 * account/profiles
 * 
 * Confirmar:
 * 
 * Admin:
 * pode consultar/registrar pagamentos conforme role.
 * 
 * Aluno:
 * somente seus próprios dados e dados familiares autorizados.
 * 
 * Anon:
 * não consegue consultar financeiro.
 * 
 * Kids:
 * não possui acesso indevido ao financeiro de outra família.
 * 
 * ==================================================
 * 13. ÁREA ADMIN
 * ==================================================
 * 
 * Auditar:
 * 
 * Nova Matrícula
 * Alunos
 * Financeiro
 * Detalhes do aluno
 * Pagamento
 * Biometria
 * 
 * Confirmar que:
 * 
 * Nova Matrícula
 * → cria student correto.
 * 
 * Ao abrir aluno:
 * 
 * Admin consegue visualizar:
 * 
 * - dados pessoais;
 * - matrícula;
 * - plano;
 * - status;
 * - pagamentos;
 * - frequência;
 * - biometria.
 * 
 * Não deve existir divergência entre telas.
 * 
 * ==================================================
 * 14. ÁREA ALUNO
 * ==================================================
 * 
 * Confirmar que após matrícula Admin:
 * 
 * Aluno consegue acessar normalmente.
 * 
 * Verificar:
 * 
 * - login;
 * - senha inicial;
 * - troca obrigatória;
 * - plano;
 * - status;
 * - pagamentos;
 * - frequência.
 * 
 * Confirmar que uma matrícula criada manualmente pelo Admin é indistinguível, para a Área Aluno, de uma matrícula criada pelo fluxo público, exceto pelos metadados internos de origem do pagamento.
 * 
 * ==================================================
 * 15. BIOMETRIA
 * ==================================================
 * 
 * Não alterar biometria.
 * 
 * Apenas verificar se:
 * 
 * student_id
 * → people_id
 * → facial_profile
 * 
 * continua íntegro.
 * 
 * Confirmar que uma matrícula criada pelo Admin pode posteriormente receber:
 * 
 * Cadastro facial
 * → facial_profile
 * → consent
 * → terminal
 * → attendance.
 * 
 * ==================================================
 * 16. FREQUÊNCIA
 * ==================================================
 * 
 * Confirmar que o student criado pelo Admin é compatível com:
 * 
 * - terminal;
 * - facial recognition;
 * - attendance;
 * - regra de crédito por dia.
 * 
 * Verificar especialmente:
 * 
 * status = ativo
 * 
 * deve tornar o aluno elegível ao terminal quando todas as outras regras forem satisfeitas.
 * 
 * ==================================================
 * 17. PAGAMENTO PRESENCIAL E ASAAS
 * ==================================================
 * 
 * IMPORTANTE:
 * 
 * Não misturar os dois conceitos.
 * 
 * Pagamento manual:
 * 
 * origin = admin/manual
 * payment_method = dinheiro/débito/transferência
 * status = paid
 * 
 * Pagamento Asaas:
 * 
 * origin = asaas/public/admin
 * asaas_payment_id preenchido
 * payment_events utilizado
 * webhook responsável pela confirmação.
 * 
 * Identificar qualquer mistura incorreta.
 * 
 * ==================================================
 * 18. RECORRÊNCIA
 * ==================================================
 * 
 * Auditar o que acontece depois da primeira matrícula manual.
 * 
 * Exemplo:
 * 
 * Admin registra primeira mensalidade em dinheiro.
 * 
 * Depois:
 * 
 * próxima mensalidade
 * → é criada?
 * → é Asaas?
 * → fica pendente?
 * → aparece para aluno?
 * → aparece para Admin?
 * 
 * Não alterar nada.
 * 
 * Somente apontar o comportamento real encontrado.
 * 
 * ==================================================
 * 19. ESTORNOS
 * ==================================================
 * 
 * Auditar separadamente:
 * 
 * - pagamento Asaas estornado;
 * - pagamento manual.
 * 
 * Verificar se existe mecanismo de estorno manual.
 * 
 * Se não existir:
 * 
 * marcar como GAP.
 * 
 * Não implementar.
 * 
 * ==================================================
 * 20. TESTES DE CONFRONTAÇÃO
 * 
 * Produzir uma matriz:
 * 
 * | Cenário | Público | Admin | Asaas | Dinheiro | Área Aluno | Área Admin |
 * | Adulto | | | | | | |
 * | Kids | | | | | | |
 * | Responsável = aluno | | | | | | |
 * | Multi-filhos | | | | | | |
 * | PIX | | | | | | |
 * | Cartão | | | | | | |
 * | Dinheiro | | | | | | |
 * | Débito | | | | | | |
 * | Transferência | | | | | | |
 * | Retry | | | | | | |
 * 
 * Classificar:
 * 
 * 🟢 correto
 * 🟡 atenção
 * 🔴 problema
 * 
 * ==================================================
 * 21. DETECÇÃO DE CÓDIGO DUPLICADO
 * 
 * Pesquisar se existem múltiplas implementações de:
 * 
 * - ativação;
 * - criação de charge;
 * - provisionamento;
 * - resolução de identidade;
 * - criação de enrollment;
 * - atualização de status.
 * 
 * Objetivo:
 * 
 * garantir que a nova implementação Admin não criou uma segunda regra paralela.
 * 
 * ==================================================
 * 22. LANDING PAGE
 * 
 * OBRIGATÓRIO:
 * 
 * Confirmar que:
 * 
 * src/routes/index.tsx
 * 
 * não foi alterado pela implementação.
 * 
 * Se foi alterado, informar exatamente o que mudou.
 * 
 * NÃO REVERTER.
 * 
 * NÃO ALTERAR.
 * 
 * ==================================================
 * 23. BANCO
 * 
 * Executar somente auditoria read-only.
 * 
 * Verificar:
 * 
 * - FKs;
 * - constraints;
 * - indexes;
 * - RLS;
 * - enums;
 * - triggers;
 * - functions;
 * - órfãos;
 * - duplicidades.
 * 
 * Especialmente:
 * 
 * charges sem enrollment;
 * charges sem student;
 * enrollments sem student;
 * payment_events sem charge;
 * students sem people;
 * guardians sem people.
 * 
 * ==================================================
 * 24. SEGURANÇA
 * 
 * Classificar:
 * 
 * P0 = crítico
 * P1 = alto
 * P2 = médio
 * P3 = baixo
 * 
 * Investigar especialmente:
 * 
 * - pagamento manual sem autorização;
 * - alteração de valor pelo frontend;
 * - ativação sem pagamento;
 * - duplicidade de charge;
 * - duplicidade de enrollment;
 * - criação duplicada de Auth;
 * - acesso financeiro cruzado;
 * - manipulação de people_id;
 * - manipulação de student_id.
 * 
 * ==================================================
 * 25. NÃO IMPLEMENTAR
 * 
 * Esta etapa é SOMENTE AUDITORIA.
 * 
 * Não corrigir os problemas encontrados.
 * 
 * Não criar migration.
 * 
 * Não editar arquivos.
 * 
 * Não alterar banco.
 * 
 * Não alterar RLS.
 * 
 * Não alterar Asaas.
 * 
 * Não alterar webhook.
 * 
 * Não alterar Landing Page.
 * 
 * Apenas apresentar os achados.
 * 
 * ==================================================
 * RELATÓRIO FINAL OBRIGATÓRIO
 * 
 * Entregar:
 * 
 * 1. Resumo executivo.
 * 2. Estado real do banco.
 * 3. Fluxo Admin.
 * 4. Fluxo Público.
 * 5. Fluxo Adulto.
 * 6. Fluxo Kids.
 * 7. Fluxo Responsável = Aluno.
 * 8. Financeiro.
 * 9. Dinheiro.
 * 10. Débito.
 * 11. Transferência.
 * 12. PIX.
 * 13. Cartão.
 * 14. Asaas.
 * 15. Webhook.
 * 16. Ativação.
 * 17. Provisionamento.
 * 18. Área Admin.
 * 19. Área Aluno.
 * 20. Biometria.
 * 21. Frequência.
 * 22. RLS.
 * 23. Idempotência.
 * 24. Duplicidades.
 * 25. Órfãos.
 * 26. Código legado.
 * 27. Código duplicado.
 * 28. Security review.
 * 29. P0.
 * 30. P1.
 * 31. P2.
 * 32. P3.
 * 33. O que está 100% conectado.
 * 34. O que está parcialmente conectado.
 * 35. O que NÃO está conectado.
 * 36. O que precisa ser corrigido.
 * 37. O que NÃO deve ser alterado.
 * 38. Matriz Admin × Aluno × Público × Asaas.
 * 39. Confirmação de que a Landing Page permanece intacta.
 * 40. DECISÃO FINAL:
 * 
 * 🟢 PRONTO
 * 🟡 PRONTO COM RESSALVAS
 * 🔴 NÃO PRONTO
 * 
 * IMPORTANTE:
 * 
 * NÃO CONFUNDIR "IMPLEMENTADO" WITH "AUDITADO".
 * 
 * O objetivo desta auditoria é descobrir se a implementação realmente funciona de ponta a ponta e se todas as áreas estão utilizando a mesma fonte de verdade.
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
