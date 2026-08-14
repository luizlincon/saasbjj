# Plano de Implementação — Recebimento Manual via Asaas

Implementar a funcionalidade de baixa manual de cobranças integradas ao Asaas, permitindo que administradores confirmem pagamentos recebidos presencialmente sem criar um financeiro paralelo.

## Alterações Propostas

### 1. Integração Asaas
- Adicionar `receiveInCash` ao objeto `AsaasClient` em `src/lib/payments/asaas.server.ts`.
- Implementar a chamada ao endpoint `POST /v3/payments/{id}/receiveInCash`.

### 2. Lógica de Servidor
- Criar `src/services/admin-payments.functions.ts` com a função `receivePaymentManually`.
- Validar roles `admin` ou `admin_master`.
- Buscar dados da cobrança no banco (valor, status, `asaas_payment_id`) antes de chamar o Asaas.
- Garantir que a ativação final seja feita pelo fluxo de webhook já existente (`PAYMENT_RECEIVED`).

### 3. Interface Administrativa
- Modificar `src/routes/_authenticated/_admin.financeiro.tsx` para incluir a ação "Receber manualmente" em cobranças elegíveis.
- Criar um modal de confirmação com seleção do método de pagamento (Dinheiro, Débito, Transferência, PIX externo) para fins de log.

### 4. Auditoria e Idempotência
- Registrar a operação no campo `charges.payment_log`.
- Prevenir múltiplas baixas para a mesma cobrança.

## Detalhes Técnicos
- O frontend envia apenas o ID da cobrança e o método de pagamento.
- O servidor é a única autoridade sobre o valor e o status elegível.
- Nenhuma alteração na Landing Page (`src/routes/index.tsx`), respeitando o checkpoint `8bd08c2`.

## User Review Required

> [!IMPORTANT]
> A implementação depende da API Key do Asaas configurada no ambiente. Confirmaremos o sucesso da operação através do recebimento do webhook simulado ou real em ambiente de Sandbox.
