# Plano de Implementação — Matrícula Administrativa

Implementação de fluxo administrativo para matrículas com suporte a pagamentos presenciais, preservando o fluxo público e a identidade central (`people`).

## Alterações Técnicas

### 1. Banco de Dados (Migration)
- Atualizar enum `payment_method` para incluir: `dinheiro`, `debito`, `transferencia`.
- Adicionar colunas de auditoria na tabela `charges`:
    - `origin`: enum ou text (default 'public').
    - `created_by`: uuid (referência a `auth.users`).
    - `notes`: text.
- Garantir `GRANT` e políticas RLS para os novos campos.

### 2. Lógica de Servidor (Core)
- **Extração de Ativação:** Criar `src/services/enrollment-activation.server.ts` contendo `activateEnrollmentAfterPayment`.
    - Esta função lidará com: status do `student`, status da `enrollment`, marcação da `charge` e disparar `provisionAccessForStudent`.
- **Nova Server Function:** Criar `src/services/admin-enrollment.functions.ts` para processar a matrícula administrativa.
    - Deve ser idempotente.
    - Deve validar permissão `is_admin()`.
    - Se pagamento for `dinheiro/debito/transferencia`, ativa imediatamente via `activateEnrollmentAfterPayment`.
    - Se for `PIX/cartao`, gera cobrança no Asaas e aguarda webhook.

### 3. Interface Administrativa
- Criar nova rota: `src/routes/_authenticated/_staff.matricula-nova.tsx`.
- Wizard administrativo com os passos:
    1. **Tipo:** Adulto ou Kids.
    2. **Identidade:** Busca/Cadastro de `people` (Responsável e/ou Aluno).
    3. **Plano/Turma:** Seleção baseada nas tabelas `plans` e `classes`.
    4. **Pagamento:** Escolha do método (incluindo manuais).
    5. **Confirmação:** Resumo e processamento.
- Adicionar botão "Nova Matrícula" na lista de alunos (já existe um link para `/matricula`, que será redirecionado ou mantido, mas o ideal é um botão específico para o fluxo admin).

### 4. Integração Asaas
- Nenhuma alteração no webhook ou na API Asaas existente.
- A função de ativação extraída será chamada pelo webhook para manter DRY.

## Testes de Verificação
- [ ] Teste A: Matrícula Adulto + Dinheiro (Ativação imediata + Provisionamento).
- [ ] Teste B: Matrícula Kids + Dinheiro (Vinculação Family + Ativação imediata).
- [ ] Teste C: Matrícula Admin + PIX (Geração de QR Code Asaas + Aguardar Webhook).
- [ ] Teste D: Verificação de Auditoria (Campos `created_by` e `origin` preenchidos).
- [ ] Teste E: Verificação de Idempotência (Cliques duplos).

## Segurança
- Validação server-side de todos os inputs (Zod).
- Verificação de papel administrativo em todas as operações de escrita.
- Bloqueio de edição manual de preços (autoridade é o servidor).
