import { createFileRoute, Link } from "@tanstack/react-router";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { Check } from "lucide-react";

export const Route = createFileRoute("/")({
  component: LandingPage,
});

function LandingPage() {
  return (
    <div className="min-h-screen bg-background text-foreground font-sans selection:bg-accent selection:text-accent-foreground whitespace-pre-wrap p-8 font-mono text-xs">
      AUDITORIA 3 — COMPETÊNCIA MENSAL + INTERRUPTOR DE COBRANÇA
      PROGRESSIVE BJJ / ASAAS

      MODO ESTRITAMENTE READ-ONLY.

      NÃO ALTERAR NADA.

      Não executar:
      - INSERT
      - UPDATE
      - DELETE
      - migration
      - alteração de código
      - alteração de RLS
      - alteração de Secrets
      - chamada real à API do Asaas
      - criação de cobrança
      - baixa de cobrança
      - cancelamento de assinatura
      - alteração de assinatura
      - alteração de status financeiro
      - alteração da Landing Page

      A auditoria deve ser exclusivamente investigativa e o relatório deve ser entregue no CHAT.

      ==================================================
      1. OBJETIVO DA AUDITORIA
      ==================================================

      Queremos avaliar a viabilidade de um novo modelo financeiro:

      TODOS os planos são recorrentes mensalmente.

      A diferença entre:

      - Mensal
      - Semestral
      - Anual

      é somente a duração contratual.

      Exemplo:

      Plano Mensal:
      12/08/2026 → cobrança mensal → contrato mensal

      Plano Semestral:
      12/08/2026 → cobrança mensal → contrato de 6 meses

      Plano Anual:
      12/08/2026 → cobrança mensal → contrato de 12 meses

      A assinatura do Asaas permanece mensal.

      O Progressive controla a duração contratual.

      ==================================================
      2. CONCEITO "COMPETÊNCIA MENSAL"
      ==================================================

      Queremos que cada cobrança represente uma competência:

      Exemplo:

      AGOSTO/2026
      SETEMBRO/2026
      OUTUBRO/2026
      NOVEMBRO/2026

      Cada competência deve possuir uma única obrigação financeira.

      Investigar se o sistema atual consegue representar claramente:

      - competência;
      - vencimento;
      - valor;
      - status;
      - forma de pagamento;
      - origem;
      - Asaas Payment ID;
      - Asaas Subscription ID;
      - data de pagamento;
      - administrador responsável quando manual.

      Não criar campos.

      Somente verificar se já existem campos reutilizáveis.

      ==================================================
      3. MODELO FINANCEIRO DESEJADO
      ==================================================

      Fluxo ONLINE:

      Cliente
      ↓
      Assinatura mensal Asaas
      ↓
      Asaas gera cobrança da competência
      ↓
      Cliente paga PIX/cartão
      ↓
      Asaas confirma
      ↓
      Webhook PAYMENT_RECEIVED
      ↓
      Progressive identifica a competência
      ↓
      Charge = PAGO
      ↓
      Aluno permanece ATIVO
      ↓
      Próxima competência continua normalmente

      ==================================================
      4. MODELO DE RECEBIMENTO MANUAL
      ==================================================

      Quando o cliente paga presencialmente:

      Admin
      ↓
      Seleciona a competência atual
      ↓
      Clica:

      "Receber manualmente"

      Modal:

      "Confirmar recebimento manual?"

      Aluno: João
      Competência: Agosto/2026
      Valor: R$ 130,00
      Vencimento: 15/08/2026

      Forma:

      ○ Dinheiro
      ○ Débito
      ○ Transferência
      ○ PIX externo

      CONFIRMAR RECEBIMENTO

      Depois:

      Progressive
      ↓
      identifica a cobrança da competência
      ↓
      Asaas recebe a baixa daquela cobrança
      ↓
      Asaas = RECEIVED
      ↓
      Webhook PAYMENT_RECEIVED
      ↓
      Progressive = PAGO
      ↓
      Subscription permanece ACTIVE
      ↓
      Próxima competência permanece Setembro/2026

      IMPORTANTE:

      NÃO queremos cancelar a assinatura.

      NÃO queremos criar uma segunda cobrança.

      NÃO queremos criar um pagamento paralelo.

      NÃO queremos marcar localmente como pago sem confirmação do Asaas.

      Queremos apenas quitar a cobrança daquela competência.

      ==================================================
      5. "INTERRUPTOR DO MÊS"
      ==================================================

      Auditar se é possível implementar o conceito:

      COMPETÊNCIA ATUAL
      =
      cobrança que será paga.

      Quando o Admin confirmar pagamento manual:

      "INTERROMPER COBRANÇA DESTA COMPETÊNCIA"

      O sistema deve garantir:

      Agosto = recebido
      Setembro = próxima cobrança

      A assinatura continua ativa.

      Investigar se isso pode ser feito simplesmente utilizando:

      POST /payments/{"{id}"}/receiveInCash

      ou se em determinados cenários é necessário alterar:

      nextDueDate

      da Subscription.

      IMPORTANTE:

      NÃO executar nenhuma dessas operações.

      Somente determinar qual abordagem é tecnicamente correta.

      ==================================================
      6. ASAAS SUBSCRIPTION
      ==================================================

      Auditar:

      src/lib/payments/asaas.server.ts

      Verificar:

      - createSubscription;
      - updateSubscription;
      - nextDueDate;
      - endDate;
      - maxPayments;
      - cycle;
      - subscription status;
      - payments da subscription;
      - cancelamento;
      - suspensão;
      - reativação.

      Determinar exatamente:

      1. Uma assinatura mensal pode permanecer ativa após uma cobrança ser recebida manualmente?
      2. A próxima cobrança continua normalmente?
      3. É possível alterar somente a próxima cobrança?
      4. Alterar nextDueDate é necessário?
      5. receiveInCash é suficiente quando a cobrança já existe?
      6. Existe risco de o Asaas gerar uma cobrança duplicada?

      ==================================================
      7. TABELA SUBSCRIPTIONS
      ==================================================

      Auditar a estrutura REAL de:

      public.subscriptions

      Mapear:

      - campos;
      - FKs;
      - constraints;
      - índices;
      - status;
      - asaas_subscription_id;
      - enrollment_id;
      - cycle;
      - datas;
      - valores.

      Determinar se ela consegue representar:

      Subscription Asaas
      +
      Contrato Progressive.

      Não alterar nada.

      ==================================================
      8. TABELA CHARGES
      ==================================================

      Auditar:

      public.charges

      Mapear:

      - id;
      - enrollment_id;
      - student_id;
      - amount;
      - status;
      - due_date;
      - payment_method;
      - asaas_payment_id;
      - asaas_subscription_id;
      - origin;
      - created_by;
      - payment_log;
      - demais campos relevantes.

      Determinar se uma charge representa naturalmente uma competência mensal.

      Verificar se existe risco de:

      DUAS charges
      para
      A MESMA competência.

      ==================================================
      9. DUPLICIDADE POR COMPETÊNCIA
      ==================================================

      Investigar se existe constraint ou regra impedindo:

      Aluno X
      +
      Agosto/2026
      +
      duas cobranças.

      Se NÃO existir:

      classificar como risco.

      Não criar constraint.

      Somente recomendar.

      ==================================================
      10. WEBHOOK
      ==================================================

      Auditar:

      src/routes/api/public/asaas-webhook.ts

      Verificar como o webhook encontra a cobrança local.

      Hoje ele usa:

      asaas_payment_id?

      subscription_id?

      externalReference?

      Outro identificador?

      Determinar qual deve ser a chave principal para:

      PAYMENT_RECEIVED
      PAYMENT_CONFIRMED
      PAYMENT_OVERDUE
      PAYMENT_REFUNDED

      Especial atenção:

      Uma Subscription pode gerar várias Payments.

      Portanto:

      Subscription ID NÃO pode substituir o Payment ID para identificar uma competência específica.

      ==================================================
      11. RECEBIMENTO MANUAL
      ==================================================

      Auditar:

      receivePaymentManually

      Verificar a implementação atual após o P0 encontrado.

      IMPORTANTE:

      O fallback inseguro NÃO deve ser aceito.

      A regra desejada é:

      Se cobrança é Asaas:
      → precisa existir asaas_payment_id
      → Asaas deve confirmar
      → Progressive sincroniza.

      Se cobrança é realmente manual:
      → precisa existir uma origem explicitamente manual
      → não pode ser confundida com uma falha de criação no Asaas.

      Nunca:

      asaas_payment_id = NULL
      → considerar automaticamente manual.

      ==================================================
      12. FALHA ASAAS
      ==================================================

      Auditar o cenário:

      Admin cria matrícula com PIX.

      Asaas retorna:

      401
      400
      404
      500
      timeout

      Verificar o que acontece atualmente.

      Especialmente:

      - charge local é criada?
      - enrollment é criada?
      - student fica ativo?
      - cobrança fica pendente?
      - existe rollback?
      - existe status de erro?
      - Admin consegue tentar novamente?
      - existe risco de cobrança órfã?

      Não corrigir.

      ==================================================
      13. MATRÍCULA PÚBLICA
      ==================================================

      Auditar:

      processEnrollmentCheckout

      Verificar se a futura Subscription mensal pode ser integrada sem alterar:

      - wizard;
      - UX;
      - dados coletados;
      - login;
      - identidade people;
      - pagamento;
      - fluxo de matrícula.

      A Landing Page NÃO deve ser alterada.

      ==================================================
      14. MATRÍCULA ADMIN
      ==================================================

      Auditar:

      processAdminEnrollment

      Verificar se suporta:

      PIX;
      Cartão;
      Dinheiro;
      Débito;
      Transferência;
      PIX externo.

      Determinar como cada um deve funcionar dentro do novo modelo.

      ==================================================
      15. PLANOS
      ==================================================

      Auditar:

      plans
      plan_prices

      Determinar:

      - valor mensal;
      - duração contratual;
      - ciclo;
      - months;
      - primeiro vencimento;
      - due_day;
      - first_due_date.

      Confirmar:

      Semestral = cobrança mensal × 6 meses

      Anual = cobrança mensal × 12 meses

      Mensal = cobrança mensal × 1 mês

      NÃO assumir que o valor total do contrato deve ser cobrado imediatamente.

      ==================================================
      16. REGRA DOS 10 DIAS
      ==================================================

      Auditar a regra existente de taxa de matrícula.

      Determinar como ela deve funcionar com Subscription:

      Primeira cobrança:

      Mensalidade
      +
      Taxa de matrícula, quando aplicável.

      Cobranças seguintes:

      Somente mensalidade.

      Verificar se o sistema atual consegue fazer isso sem alterar a mensalidade recorrente.

      Não implementar.

      ==================================================
      17. RENOVAÇÃO CONTRATUAL
      ==================================================

      Como todas as cobranças são mensais, mas o contrato pode ser:

      1 mês
      6 meses
      12 meses

      investigar:

      Quando chega ao final do contrato?

      A Subscription deve:

      A) continuar automaticamente;
      B) parar;
      C) aguardar renovação;
      D) continuar até cancelamento.

      O requisito de negócio desejado é:

      "Cadastro renovado automaticamente até o cliente pedir cancelamento."

      Determinar se a arquitetura atual suporta isso.

      ==================================================
      18. CANCELAMENTO
      ==================================================

      Auditar:

      Cliente pede cancelamento.

      Determinar a cadeia correta:

      Progressive
      ↓
      cancelamento solicitado
      ↓
      Asaas Subscription cancelada
      ↓
      não gera próxima cobrança
      ↓
      Webhook/retorno
      ↓
      enrollment encerrada
      ↓
      student atualizado conforme regra.

      Não implementar.

      ==================================================
      19. INADIMPLÊNCIA
      ==================================================

      Auditar:

      PAYMENT_OVERDUE

      Determinar:

      - charge fica vencida?
      - student vira inadimplente?
      - enrollment continua ativa?
      - biometria continua permitida?
      - próxima cobrança é gerada?
      - existe bloqueio?

      Não alterar regras.

      Somente mapear.

      ==================================================
      20. MATRIZ DE CENÁRIOS
      ==================================================

      Criar tabela:

      | Cenário | Asaas | Progressive | Próxima cobrança | Risco |
      |---|---|---|---|---|
      | PIX pago | | | | |
      | Cartão pago | | | | |
      | Dinheiro manual | | | | |
      | Débito manual | | | | |
      | Transferência manual | | | | |
      | PIX externo manual | | | | |
      | Asaas 401 | | | | |
      | Asaas timeout | | | | |
      | Webhook duplicado | | | | |
      | Webhook atrasado | | | | |
      | Cobrança vencida | | | | |
      | Cancelamento | | | | |

      ==================================================
      21. ARQUITETURA RECOMENDADA
      ==================================================

      Sem implementar, apresentar o desenho técnico recomendado:

      IDENTIDADE
      people

      CONTRATO
      enrollments

      ASSINATURA
      subscriptions

      COMPETÊNCIA
      charges

      GATEWAY
      Asaas

      CONFIRMAÇÃO
      Webhook

      PAGAMENTO MANUAL
      receiveInCash

      REGRA:

      1 competência
      =
      1 charge

      1 subscription
      =
      várias charges

      1 enrollment
      =
      1 contrato

      1 payment
      =
      1 competência

      ==================================================
      22. SEGURANÇA FINANCEIRA
      ==================================================

      Confirmar se é possível garantir:

      NUNCA:

      Asaas falhou
      → Progressive = pago.

      NUNCA:

      asaas_payment_id NULL
      → automaticamente interpretar como manual.

      NUNCA:

      duas cobranças para a mesma competência.

      NUNCA:

      cancelar Subscription apenas porque uma competência foi paga manualmente.

      NUNCA:

      criar cobrança paralela para substituir uma cobrança Asaas existente.

      ==================================================
      23. LANDING PAGE
      ==================================================

      NÃO ALTERAR.

      Somente auditar:

      src/routes/index.tsx

      Comparar com checkpoint:

      8bd08c2

      Se houver diferença:

      somente relatar.

      NÃO RESTAURAR.

      NÃO EDITAR.

      ==================================================
      24. TESTE 6573
      ==================================================

      Somente leitura.

      Auditar novamente:

      17aaabbe-c5e3-451c-83dc-0b35f64ec76b

      Verificar:

      - status;
      - payment_method;
      - asaas_payment_id;
      - asaas_subscription_id;
      - payment_log;
      - enrollment;
      - student;
      - people;
      - provisionamento;
      - eventos.

      NÃO ALTERAR.

      Determinar se esse registro representa:

      - teste;
      - legado;
      - erro;
      - pagamento real;
      - cobrança sem Asaas.

      ==================================================
      25. CLASSIFICAÇÃO DE RISCOS
      ==================================================

      Classificar:

      P0 = pode gerar divergência financeira real.

      P1 = pode gerar cobrança duplicada ou ativação incorreta.

      P2 = problema operacional.

      P3 = melhoria de UX/documentação.

      ==================================================
      26. DECISÃO FINAL
      ==================================================

      Responder obrigatoriamente:

      1. O conceito "interruptor do mês" é compatível com o Asaas?
      2. Podemos quitar manualmente somente a cobrança daquele mês?
      3. A Subscription continua ativa?
      4. A próxima competência continua normalmente?
      5. Precisamos alterar nextDueDate?
      6. receiveInCash é suficiente?
      7. Como identificar cada competência?
      8. Como impedir duas charges para o mesmo mês?
      9. Como tratar PIX externo?
      10. Como tratar dinheiro?
      11. Como tratar débito?
      12. Como tratar transferência?
      13. Como tratar erro 401?
      14. Como tratar timeout?
      15. Como tratar webhook atrasado?
      16. Como tratar inadimplência?
      17. Como cancelar?
      18. Como renovar automaticamente?
      19. O modelo serve para mensal, semestral e anual?
      20. O fluxo público e Admin podem utilizar o mesmo motor?
      21. O fallback P0 precisa ser removido?
      22. O teste 6573 precisa de tratamento antes de prosseguir?
      23. A arquitetura atual suporta o modelo?
      24. Quais alterações seriam necessárias?
      25. Quais alterações NÃO devem ser feitas?

      ==================================================
      27. GO / NO-GO
      ==================================================

      Dar uma decisão final:

      🟢 GO
      🟡 GO COM RESSALVAS
      🔴 NO-GO

      Não implementar nada.

      Não alterar banco.

      Não alterar código.

      Não alterar Secrets.

      Não alterar Asaas.

      Não alterar Landing Page.

      PARE APÓS O RELATÓRIO.
    </div>
  );
}
