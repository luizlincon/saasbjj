# Plano de Implementação — FASE 2

## Objetivo
Bloqueio absoluto do fallback financeiro local para cobranças sem vínculo com o Asaas (`asaas_payment_id` NULL) na função de recebimento manual, garantindo integridade financeira e eliminando o risco P0.

## Alterações Técnicas

### 1. Server Function (`src/services/admin-payments.functions.ts`)
- **Validação de Vínculo:** Adicionar verificação obrigatória: se `charge.asaas_payment_id` for `NULL`, a operação deve ser abortada com erro 400.
- **Remoção de Fallback:** Excluir o bloco `else` que chamava `activateEnrollmentAfterPayment` e realizava ativação local arbitrária.
- **Fluxo Único:** O recebimento manual passará a ser exclusivamente uma interface para o `receiveInCash` do Asaas.

### 2. Interface Administrativa (`src/routes/_authenticated/_admin.financeiro.tsx`)
- **Proteção UI:** Ocultar o botão "Receber Manualmente" (`Banknote`) caso `asaas_payment_id` seja nulo ou indefinido.
- **Consistência:** Garantir que o admin receba feedback claro caso tente burlar a interface (via erro da server function).

## Critérios de Aceite
- [ ] Cobranças com `asaas_payment_id` PRESENTE e status `pendente/vencido` podem ser baixadas.
- [ ] Cobranças com `asaas_payment_id` NULL são bloqueadas no servidor e o botão é ocultado na UI.
- [ ] Nenhuma ativação local (`activateEnrollmentAfterPayment`) ocorre via `receivePaymentManually`.
- [ ] Tentativas não autorizadas ou duplicadas continuam bloqueadas.

## Invariantes
- **Landing Page:** O arquivo `src/routes/index.tsx` não será modificado.
- **Asaas:** O motor de ativação via webhook permanece intacto.
