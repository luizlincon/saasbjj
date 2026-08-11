# Camada 2A: Motor Financeiro + Asaas + Status Automático

Implementação do motor financeiro da academia Progressive BJJ utilizando Asaas como gateway de pagamento único, garantindo integridade de dados e automação de status de alunos.

## Tecnologias e Segurança
- **Integração:** Asaas API (Sandbox para testes, Produção para operação real).
- **Segurança:** Secrets armazenados no Lovable Cloud, acesso restrito a Server Functions.
- **Arquitetura:** Camada modular para pagamentos (`src/lib/payments/`).

## Alterações Técnicas

### 1. Banco de Dados (Migrations)
- **Tabela `charges`:** Adicionar `asaas_payment_id`, `asaas_subscription_id`, `pix_qr_code`, `pix_copy_paste`, `invoice_url`.
- **Tabela `students` / `guardians`:** Garantir campo `asaas_customer_id`.
- **Tabela `payment_logs`:** Registrar todo o histórico de transações e webhooks (idempotência).
- **Triggers:** Automação de status do aluno baseada no vencimento/pagamento de cobranças.

### 2. Integração Asaas (`src/lib/asaas.server.ts`)
- Módulos para gerenciar Clientes, Cobranças e Assinaturas.
- Tratamento de erros e logging seguro (sem expor tokens).
- Lógica de reaproveitamento de `asaas_customer_id` por CPF.

### 3. Webhook (`src/routes/api/public/asaas-webhook.ts`)
- Handler para eventos: `PAYMENT_CONFIRMED`, `PAYMENT_OVERDUE`, `PAYMENT_DELETED`, `SUBSCRIPTION_DELETED`.
- Implementação de idempotência via `payment_logs`.

### 4. Fluxo de Matrícula (`src/services/enrollment.functions.ts`)
- Recálculo de preços no servidor (Proteção contra R$1 forjado).
- Aplicação da "Regra dos 10 dias" para taxa de adesão (R$0 vs R$80).
- Criação transacional: Banco local + Asaas (Subscription/Charge).

### 5. UI & Dashboard
- **Regularização:** Página `/regularizacao` para alunos inadimplentes visualizarem e pagarem débitos.
- **Dashboard Admin:** KPIs reais (Receita, Inadimplência, Ativos) baseados em `charges`.
- **Visibilidade:** RLS para garantir que Professores vejam apenas o status (dias de atraso) e não valores.

## Resumo de Regras de Negócio
- **Inadimplência:** Status muda para `INADIMPLENTE` imediatamente no vencimento.
- **Suspensão/Cancelamento:** Ações administrativas que interrompem cobranças futuras no Asaas.
- **Preços:** Fonte da verdade é a tabela `plan_prices` no banco.
