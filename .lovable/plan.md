# Matrícula Fluida + Criação Automática de Acesso

Auditoria READ-ONLY concluída. Nada foi alterado. Abaixo o diagnóstico e o plano técnico.

## 1. Diagnóstico do fluxo atual

**Como o usuário é criado hoje**
- Apenas manualmente em `/auth` (modo "signup" com e-mail + senha). Não existe nenhuma criação automática de conta.
- O trigger `handle_new_user` cria `profiles` + role `student` no signup.

**Bloqueio principal (conflito direto com o objetivo)**
- `src/routes/matricula.tsx` exige sessão: no envio final há `if (!user?.id) throw new Error("Sessão expirada")`.
- `upsertGuardianForUser(user.id, ...)`, `createStudent({ user_id: user.id })` e `contract_acceptances.accepted_by_user_id` dependem do usuário logado.
- Ou seja: hoje a matrícula **não é pública de fato** — o cliente precisa ter conta antes de concluir.

**Onde o pagamento é confirmado / aluno ativado**
- `src/routes/api/public/asaas-webhook.ts`: eventos `PAYMENT_RECEIVED/CONFIRMED` → `charges.status = pago`, `students inativo → ativo`, `enrollments → ativa`. Idempotência por `payment_events.asaas_event_id`.
- **Bug crítico encontrado:** o webhook importa o cliente do navegador (`@/integrations/supabase/client`, chave publicável, sem sessão). Essas escritas só funcionam se houver política aberta; correto seria o cliente de serviço no servidor.

**Onde a identidade é resolvida**
- `people`: `src/lib/people-utils.ts` (`getOrCreatePerson`: user_id → CPF → cria) e `src/lib/family-identity.server.ts` (filho no contexto da família).
- Vínculo dos papéis: `linkStudentToPerson` / `linkGuardianToPerson`, chamados por `processEnrollmentCheckout` com `supabaseAdmin`.
- `students` / `guardians` são criados **no frontend** (`services/students.ts`, `services/guardians.ts`); `enrollments`, `charges`, `class_enrollments` e `contract_acceptances` também são inseridos direto pelo navegador em `matricula.tsx`.

**Propagação de user_id**
- Servidor lê o token via `getOptionalUserId()` (`src/lib/auth-context.server.ts`). Em matrícula anônima retorna `null` — hoje isso nunca acontece porque o wizard exige login.

**Conflitos com a nova regra**
1. Wizard exige sessão (itens 1 e 4 do pedido).
2. Escrita de dados sensíveis pelo cliente (aluno/matrícula/cobrança) — incompatível com "somente o servidor ativa".
3. Webhook sem cliente de serviço e sem criação de conta.
4. Não existe `must_change_password`, nem retry de falha de criação de conta, nem registro de conflito de e-mail.

## 2. Alterações previstas

**Banco (1 migration)**
- `profiles.must_change_password boolean not null default false`.
- Nova tabela `account_provisioning` (people_id, email, status: pendente/criado/conflito/erro, tentativas, erro, timestamps) + GRANTs + RLS (somente admin lê; serviço escreve).
- Políticas mínimas para permitir a matrícula anônima **apenas via servidor** (nenhum GRANT novo para `anon`).

**Servidor**
- `src/services/enrollment.functions.ts`: passa a ser o único responsável por criar/reutilizar `people`, `student`, `guardian`, `guardian_students`, `enrollment` pendente, `charge` pendente, `class_enrollments` e aceite de contrato — tudo com `supabaseAdmin`, sem exigir sessão. Preços, taxa de adesão e vencimento permanecem exatamente como estão.
- Novo `src/lib/account-provisioning.server.ts`: `provisionAccessForPayer(peopleId)` — ordem people.user_id → auth user vinculado → e-mail (com validação) → criação; senha inicial = CPF normalizado; `must_change_password = true`; idempotente; conflito de e-mail → grava em `account_provisioning` e não cria nada.
- `src/routes/api/public/asaas-webhook.ts`: trocar o cliente do navegador pelo `supabaseAdmin`; após confirmar pagamento e ativar aluno/matrícula, chamar o provisionamento. Falha na conta **não** reverte pagamento — registra para retry.
- Nova server function admin de retry do provisionamento.

**Frontend**
- `src/routes/matricula.tsx`: remover a dependência de `user`; enviar tudo em uma única chamada ao checkout; manter passos, grade oficial, contrato e telas PIX/cartão intactos.
- `src/routes/auth.tsx`: aviso de primeiro acesso ("use o e-mail da matrícula e seu CPF como senha inicial"), manter "Esqueci minha senha", sem exibir CPF.
- Nova tela de troca obrigatória de senha após login quando `must_change_password = true` (bloqueia o painel até trocar).
- `src/services/students.ts` / `guardians.ts`: passam a ser usados só pelo admin; caminhos anônimos migram para o servidor.

## 3. Riscos
- Escrita anônima da matrícula concentrada no servidor: endpoint público precisa de validação forte (CPF válido, e-mail normalizado, plano/turmas conferidos no banco) — já parcialmente presente.
- Senha inicial = CPF é fraca por natureza; mitigada pela troca obrigatória no primeiro acesso.
- Fusão indevida por e-mail: bloqueada por padrão, exige resolução administrativa.
- Trocar o cliente do webhook pode expor políticas que hoje "funcionam" por engano; será validado com um evento de teste.

## 4. Rollback
- Migration reversível: `drop column must_change_password`, `drop table account_provisioning`.
- Código por reversão de commit; o webhook mantém o comportamento atual de ativação mesmo sem o módulo de contas.
- Nenhuma alteração em preços, biometria (`facial_profiles.student_id`), frequência (`attendance.student_id`), grade oficial ou Landing Page.

## Preservado integralmente
Asaas (produção, PIX, cartão, charges, payment_events), regras de preço/taxa/vencimento, hardening de identidade (Fases 1–5, `people_id` obrigatório), biometria, frequência, grade oficial e a Landing Page `/`.
