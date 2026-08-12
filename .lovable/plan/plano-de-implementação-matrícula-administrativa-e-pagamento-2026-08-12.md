# Plano de Implementação: Matrícula Administrativa e Pagamento Presencial

Implementação de um fluxo interno para que administradores possam matricular alunos diretamente, suportando pagamentos presenciais com ativação imediata e provisionamento de acesso, enquanto mantém a integridade da Landing Page e do fluxo público.

## Alterações Técnicas

### 1. Hardening e Serviços (Server-side)
- **`src/services/admin-enrollment.functions.ts`**:
    - Refatorar para garantir validação rigorosa de `admin` ou `admin_master` via `context.userId`.
    - Implementar resolução de identidade (`people`) baseada em CPF antes de criar novos registros.
    - Integrar `signupFeeFor` e `firstDueDate` para garantir que o preço e o vencimento venham do servidor.
    - Suportar métodos de pagamento presenciais (`dinheiro`, `debito`, `transferencia`) que ativam a matrícula sem passar pelo Asaas.
    - Adicionar `origin: 'admin'` e `created_by` em `charges` para auditoria.
    - Garantir idempotência na criação de alunos, responsáveis e matrículas.
- **`src/services/enrollment-activation.server.ts`**:
    - Centralizar a lógica de ativação (usada pelo Webhook e pelo Admin).
    - Garantir que `provisionAccessForStudent` seja chamado corretamente após o pagamento confirmado.
- **`src/lib/payments/asaas.server.ts`**:
    - Melhorar a criação de `customer` vinculando corretamente ao fluxo administrativo.

### 2. Frontend Administrativo
- **`src/routes/_authenticated/_staff.matricula-nova.tsx`**:
    - Refinar o wizard de 5 etapas (Tipo, Dados, Plano, Pagamento, Confirmação).
    - Adicionar validações de CPF no frontend para melhor UX.
    - Exibir resumo financeiro transparente (Plano + Taxa de Matrícula).
    - Implementar bloqueio de duplo clique no botão de ativação.
    - Redirecionar para o perfil do aluno recém-criado após sucesso.

### 3. Integração e Segurança
- Garantir que as rotas internas sejam protegidas por `requireSupabaseAuth` e validação de role no servidor.
- Preservar `src/routes/index.tsx` (Landing Page) sem qualquer modificação.
- Manter RLS nas tabelas `people`, `students`, `guardians`, `enrollments` e `charges`.

## Checklist de Validação
- [ ] Admin pode cadastrar Adulto com pagamento em Dinheiro (ativação imediata).
- [ ] Admin pode cadastrar Kids com Responsável já existente no banco.
- [ ] O provisionamento de conta cria usuário no Auth com senha = CPF (somente números).
- [ ] Tentativa de manipular preço no frontend é ignorada pelo servidor.
- [ ] Cadastro repetido com o mesmo CPF é bloqueado ou reutiliza a `people` existente.
- [ ] Landing Page e Matrícula Pública continuam funcionando normalmente.
