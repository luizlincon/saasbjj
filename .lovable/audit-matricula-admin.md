# Auditoria Pré-Implementação: Matrícula Administrativa

## 1. Schema: `charges`
A tabela `charges` atual possui os campos básicos, mas precisa de suporte explícito para a origem administrativa e maior detalhamento do pagamento manual.

**Estado Atual:**
- `payment_method`: enum `pix`, `cartao_credito`.
- `status`: enum `pago`, `pendente`, `vencido`, `cancelado`, `estornado`.
- `payment_log`: `jsonb`.

**Necessidade Identificada:**
- Adição de valores ao enum `payment_method`: `dinheiro`, `debito`, `transferencia`.
- Adição de coluna `created_by` (uuid) para auditoria do administrador que registrou a cobrança/pagamento.
- Adição de coluna `origin` (text/enum) para distinguir `public_wizard` de `admin_panel`.
- Adição de coluna `notes` (text) para observações do administrador.

## 2. Lógica de Negócio: `Enrollment`
A lógica de ativação está espalhada no webhook.

**Refatoração Necessária:**
- Criar `src/services/enrollment-activation.server.ts` com a função `activateEnrollmentAfterPayment(chargeId: string)`.
- Reutilizar esta função no `asaas-webhook.ts` e no novo `admin-enrollment.functions.ts`.

## 3. Identidade: `people`
A arquitetura `people` está robusta e deve ser o ponto de entrada.

**Fluxo Sugerido:**
1. `identify_person` (RPC existente) para localizar CPF/Nome.
2. `getOrCreatePerson` para garantir o `people_id`.
3. Criar `student`/`guardian` sempre amarrados ao `people_id`.

## 4. RLS e Segurança
- A política `charges_admin` e `enrollments_admin` já permitem `is_admin()`.
- Novas funções de servidor (`createServerFn`) devem usar `.middleware([requireSupabaseAuth])` e validar o papel do usuário via `has_role(auth.uid(), 'admin')`.

## 5. Próximos Passos (Plano de Trabalho)
1. Migration para atualizar enums e colunas de auditoria em `charges`.
2. Extração da lógica de ativação para módulo compartilhado.
3. Implementação das funções de servidor para a matrícula administrativa.
4. Criação da interface do Wizard Administrativo em `src/routes/_authenticated/_staff.matricula-nova.tsx`.
