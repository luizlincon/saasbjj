import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: AuditProtocol,
});

function AuditProtocol() {
  return (
    <div className="min-h-screen bg-[#090909] text-[#F7F3EA] p-8 font-mono text-sm leading-relaxed overflow-auto">
      <pre className="whitespace-pre-wrap">
{`AUDITORIA FORENSE 360° PÓS-IMPLEMENTAÇÃO
MATRÍCULA ADMINISTRATIVA + PAGAMENTOS PRESENCIAIS
PROGRESSIVE BJJ

MODO ESTRITAMENTE READ-ONLY.

ATENÇÃO:
NÃO ALTERAR CÓDIGO.
NÃO ALTERAR BANCO.
NÃO EXECUTAR MIGRATION.
NÃO EXECUTAR INSERT.
NÃO EXECUTAR UPDATE.
NÃO EXECUTAR DELETE.
NÃO ALTERAR RLS.
NÃO ALTERAR SECRETS.
NÃO ALTERAR ASAAS.
NÃO ALTERAR LANDING PAGE.

A auditoria deve apenas INSPECIONAR e RELATAR.

==================================================
REGRA ABSOLUTA — LANDING PAGE
==================================================

A Landing Page está congelada no checkpoint:

8bd08c2

Arquivo:

src/routes/index.tsx

CONFIRMAR por Git/diff que NÃO sofreu alteração durante a implementação da matrícula administrativa.

Se houver alteração, classificar como P0/P1 e PARAR.

==================================================
OBJETIVO
==================================================

Auditar integralmente a nova Matrícula Administrativa e verificar se ela está realmente integrada ao restante do sistema.

A auditoria deve confrontar:

ADMIN
↓
IDENTIDADE PEOPLE
↓
STUDENT / GUARDIAN
↓
ENROLLMENT
↓
CHARGE
↓
PAGAMENTO
↓
ATIVAÇÃO
↓
AUTH
↓
ÁREA DO ALUNO
↓
BIOMETRIA
↓
TERMINAL

E, quando aplicável:

CHARGE
↓
ASAAS
↓
WEBHOOK
↓
ATIVAÇÃO

==================================================
1. INVENTÁRIO DOS ARQUIVOS
==================================================

Identificar todos os arquivos alterados na implementação.

Especial atenção:

- admin-enrollment.functions.ts
- enrollment-activation.server.ts
- enrollment-persist.server.ts
- account-provisioning.server.ts
- rotas administrativas
- componentes do wizard
- serviços financeiros
- asaas.server.ts
- asaas-webhook.ts
- people-utils.ts
- family-identity.server.ts

Comparar com o estado anterior quando possível.

Não modificar nada.

==================================================
2. MATRÍCULA ADMINISTRATIVA
==================================================

Verificar:

- rota existe;
- rota exige autenticação;
- rota exige role admin/admin_master;
- proteção existe no servidor;
- frontend não é a única barreira.

Confirmar se o fluxo permite:

ADULTO
KIDS

==================================================
3. IDENTIDADE PEOPLE
==================================================

Verificar se TODA matrícula administrativa utiliza:

people

como fonte central de identidade.

Confirmar:

CPF → people

people → student

people → guardian

Verificar:

- students.people_id NOT NULL
- guardians.people_id NOT NULL
- UNIQUE students.people_id
- UNIQUE guardians.people_id
- UNIQUE people.user_id WHERE NOT NULL

Verificar se existe algum caminho novo capaz de criar:

student sem people_id

guardian sem people_id

ou duplicar people.

Se existir, classificar.

==================================================
4. ADULTO
==================================================

Auditar o fluxo:

Admin
→ dados do aluno
→ resolve people
→ student
→ enrollment
→ charge
→ pagamento
→ ativação

Verificar se um adulto que já existe como guardian é reutilizado.

Verificar especificamente:

RESPONSÁVEL = ALUNO

Não pode criar:

People A
Student B
Guardian C

para a mesma pessoa.

Deve resultar em:

People A
├── Student
└── Guardian

==================================================
5. KIDS
==================================================

Auditar:

Responsável
→ people
→ guardian

Criança
→ people
→ student

Depois:

guardian_students
family_relationships

Verificar:

- responsável reutilizado;
- múltiplos filhos;
- criança sem CPF;
- identificação dentro do contexto familiar;
- nunca utilizar nome global para identificar criança;
- nunca atribuir user_id do responsável à criança.

==================================================
6. PAGAMENTO PRESENCIAL
==================================================

Auditar separadamente:

DINHEIRO
DÉBITO
TRANSFERÊNCIA

Para cada método verificar:

- cria charge?
- registra valor?
- registra método?
- registra origin?
- registra created_by?
- registra data/hora?
- registra observação?
- altera status para pago?
- ativa enrollment?
- ativa student?
- provisiona Auth?

Principal teste:

DINHEIRO/DÉBITO/TRANSFERÊNCIA

NÃO PODEM chamar a API do Asaas.

Confirmar por inspeção de código.

==================================================
7. ORIGEM DO PAGAMENTO
==================================================

Verificar se pagamentos administrativos ficam claramente identificados.

Esperado:

origin = admin/manual

e:

created_by = admin autenticado

Verificar se existe possibilidade de um usuário comum criar pagamento manual.

Se existir, classificar como falha de segurança.

==================================================
8. PREÇO
==================================================

Verificar se o administrador escolhe:

planId

e não envia preço como autoridade.

O servidor deve consultar:

plans
plan_prices

O preço final deve ser determinado no servidor.

Testar logicamente tentativa de:

price = 1

price = 0

price manipulado no frontend

e confirmar que o servidor ignora o valor.

==================================================
9. ASAAS
==================================================

Para PIX e cartão:

verificar:

Admin
→ enrollment
→ charge
→ Asaas customer
→ Asaas payment

Confirmar que:

- API Key permanece server-side;
- nenhuma chave chega ao frontend;
- customer correto é utilizado;
- CPF correto é utilizado;
- valor vem do servidor;
- charge recebe asaas_payment_id.

==================================================
10. WEBHOOK
==================================================

Confirmar que pagamentos Asaas continuam seguindo:

Asaas
↓
Webhook
↓
payment_events
↓
charge
↓
enrollment
↓
student
↓
provisionAccessForStudent

Verificar idempotência.

Confirmar:

UNIQUE(asaas_event_id)

Testar logicamente:

mesmo webhook duas vezes

Resultado esperado:

não criar segunda ativação;
não criar segunda conta;
não criar segunda cobrança;
não duplicar matrícula.

==================================================
11. ATIVAÇÃO
==================================================

Auditar:

src/services/enrollment-activation.server.ts

Confirmar que existe UMA lógica central de ativação.

Deve ser reutilizada por:

Webhook Asaas

e

Pagamento presencial Admin

Evitar duas implementações diferentes da mesma regra.

==================================================
12. PROVISIONAMENTO AUTH
==================================================

Após pagamento confirmado:

verificar:

- conta Auth criada;
- e-mail utilizado como login;
- CPF utilizado como senha inicial;
- CPF normalizado apenas com números;
- must_change_password = true;
- usuário existente não gera duplicidade.

IMPORTANTE:

Não expor senhas em logs.

Não armazenar senha em tabelas de negócio.

==================================================
13. ÁREA DO ALUNO
==================================================

Verificar se aluno criado pelo Admin aparece corretamente na Área do Aluno.

Confrontar:

Admin

versus

Área do Aluno.

Dados:

- Nome
- Plano
- Status
- Matrícula
- Cobrança
- Pagamento
- Frequência

Devem utilizar a mesma fonte de verdade.

==================================================
14. ÁREA ADMIN
==================================================

Verificar se matrícula criada pelo Admin aparece corretamente na área administrativa.

Verificar:

- aluno;
- responsável;
- plano;
- status;
- pagamento;
- método;
- origem;
- administrador responsável.

Não criar uma segunda fonte de dados.

==================================================
15. BIOMETRIA
==================================================

NÃO ALTERAR NADA.

Somente verificar integração.

Após matrícula Admin + ativação:

student ativo

deve continuar elegível para cadastro facial.

O cadastro facial continua sendo uma operação separada feita pelo Admin.

Não criar biometria automaticamente.

==================================================
16. TERMINAL
==================================================

Não alterar terminal.

Somente verificar se:

student ativo
+
facial_profile ativo
+
consentimento válido

é suficiente para o perfil entrar na elegibilidade existente.

==================================================
17. RLS
==================================================

Auditar:

- rota Admin;
- server functions;
- students;
- guardians;
- people;
- enrollments;
- charges;
- payment_events.

Confirmar que:

ADMIN consegue operar.

ALUNO consegue visualizar somente o que deve.

Outro aluno NÃO consegue visualizar dados.

Usuário comum NÃO consegue criar pagamento administrativo.

==================================================
18. IDEMPOTÊNCIA
==================================================

Verificar cenários:

A) duplo clique em "Finalizar"

B) retry da server function

C) webhook duplicado

D) pagamento presencial registrado duas vezes

E) provisionamento executado duas vezes

Nenhum deve gerar duplicidade financeira ou de identidade.

==================================================
19. CENÁRIOS E2E LÓGICOS
==================================================

Auditar os seguintes cenários:

A — Adulto + Dinheiro

B — Adulto + Débito

C — Adulto + Transferência

D — Adulto + PIX

E — Adulto + Cartão

F — Kids + Dinheiro

G — Kids + PIX

H — Responsável já existente

I — Adulto que também é responsável

J — Criança sem CPF

K — Dois filhos do mesmo responsável

L — CPF já existente

M — E-mail já existente

N — Duplo clique

O — Webhook duplicado

P — Usuário sem permissão

Q — Tentativa de manipular preço

R — Pagamento presencial duplicado

S — Conta Auth já existente

==================================================
20. FINANCEIRO
==================================================

Verificar se:

charges

enrollments

payment_events

asaas_customer_id

asaas_payment_id

continuam coerentes.

Não alterar registros.

Somente SELECT/read-only.

Identificar:

- órfãos;
- duplicidades;
- charges sem enrollment;
- enrollment sem student;
- charges sem student;
- payment_events sem charge;
- pagamentos presenciais sem created_by;
- pagamentos sem origin.

==================================================
21. LANDING PAGE
==================================================

CONFIRMAR ABSOLUTAMENTE:

src/routes/index.tsx

não foi alterado.

Comparar com:

commit 8bd08c2

Se houver diferença:

PARAR.

Não restaurar automaticamente.

Não modificar.

Apenas reportar.

==================================================
22. MATRIZ FINAL
==================================================

Entregar tabela:

| Área | Status | Evidência | Risco |
|------|--------|-----------|-------|
| Matrícula Admin | | | |
| Adulto | | | |
| Kids | | | |
| People | | | |
| Student | | | |
| Guardian | | | |
| Dinheiro | | | |
| Débito | | | |
| Transferência | | | |
| PIX | | | |
| Cartão | | | |
| Asaas | | | |
| Webhook | | | |
| Idempotência | | | |
| Auth | | | |
| Área Aluno | | | |
| Área Admin | | | |
| RLS | | | |
| Biometria | | | |
| Terminal | | | |
| Landing Page | | | |

==================================================
23. CLASSIFICAÇÃO
==================================================

Classificar achados:

P0 — crítico/bloqueia operação

P1 — alto risco

P2 — médio

P3 — baixo

NÃO considerar "tecnicamente pronto" apenas porque o código compila.

Confrontar fluxo completo.

==================================================
24. REGRA FINAL
==================================================

Esta é uma AUDITORIA.

NÃO IMPLEMENTAR CORREÇÕES.

NÃO ALTERAR CÓDIGO.

NÃO ALTERAR BANCO.

NÃO CRIAR MIGRATION.

NÃO ALTERAR LANDING PAGE.

Se encontrar problema:

DESCREVER:

1. causa;
2. arquivo;
3. função;
4. impacto;
5. correção recomendada.

PARE APÓS ENTREGAR O RELATÓRIO.`}
      </pre>
    </div>
  );
}
