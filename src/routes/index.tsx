/**
 * AUDITORIA FORENSE 360° — PROGRESSIVE BJJ
 * MODO ESTRITAMENTE READ-ONLY
 * RELATÓRIO EXCLUSIVAMENTE NO CHAT
 * 
 * REGRA ABSOLUTA:
 * 
 * NÃO ALTERE ABSOLUTAMENTE NADA.
 * 
 * Durante toda esta auditoria é PROIBIDO:
 * 
 * - alterar qualquer arquivo;
 * - criar arquivos;
 * - excluir arquivos;
 * - executar migration;
 * - executar INSERT;
 * - executar UPDATE;
 * - executar DELETE;
 * - executar UPSERT;
 * - alterar tabelas;
 * - alterar colunas;
 * - alterar índices;
 * - alterar constraints;
 * - alterar triggers;
 * - alterar funções SQL;
 * - alterar RLS;
 * - alterar permissões;
 * - alterar Secrets;
 * - alterar integração Asaas;
 * - alterar Webhook;
 * - alterar autenticação;
 * - alterar Landing Page;
 * - corrigir bugs;
 * - refatorar código;
 * - instalar dependências;
 * - fazer deploy;
 * - fazer Publish.
 * 
 * NÃO corrigir nenhum problema encontrado.
 * 
 * A auditoria deve ser exclusivamente:
 * 
 * - leitura de código;
 * - leitura do schema;
 * - SELECT;
 * - information_schema;
 * - pg_catalog;
 * - inspeção de FKs;
 * - inspeção de índices;
 * - inspeção de constraints;
 * - inspeção de triggers;
 * - inspeção de RLS;
 * - inspeção de Server Functions;
 * - inspeção das rotas;
 * - inspeção dos componentes;
 * - inspeção das integrações.
 * 
 * ENTREGAR TODO O RESULTADO EXCLUSIVAMENTE NO CHAT.
 * 
 * A Landing Page deve ser considerada CONGELADA.
 * Não modificar `src/routes/index.tsx`, mesmo que seja encontrada alguma melhoria.
 */
 * 
 * ==================================================
 * OBJETIVO
 * ==================================================
 * 
 * Quero descobrir se o Progressive BJJ é realmente UM SISTEMA INTEGRADO ou se existem módulos funcionando isoladamente.
 * 
 * Auditar a conexão completa:
 * 
 * AUTH
 * ↓
 * PROFILE
 * ↓
 * PEOPLE
 * ↓
 * STUDENT / GUARDIAN
 * ↓
 * MATRÍCULA
 * ↓
 * PLANO
 * ↓
 * TURMAS
 * ↓
 * ENROLLMENT
 * ↓
 * CHARGE
 * ↓
 * ASAAS
 * ↓
 * WEBHOOK
 * ↓
 * STATUS
 * ↓
 * ÁREA DO ALUNO
 * ↓
 * ADMIN
 * ↓
 * FREQUÊNCIA
 * ↓
 * BIOMETRIA
 * ↓
 * GRADUAÇÃO
 * 
 * E também:
 * 
 * GUARDIAN
 * ↓
 * GUARDIAN_STUDENTS
 * ↓
 * KIDS
 * ↓
 * FAMILY_RELATIONSHIPS
 * 
 * ==================================================
 * 1. INVENTÁRIO DO SISTEMA
 * ==================================================
 * 
 * Mapear todos:
 * 
 * - tabelas;
 * - views;
 * - funções SQL/RPC;
 * - triggers;
 * - constraints;
 * - índices;
 * - FKs;
 * - Server Functions;
 * - API Routes;
 * - rotas públicas;
 * - rotas autenticadas;
 * - rotas administrativas;
 * - serviços;
 * - componentes;
 * - contexto de autenticação;
 * - integrações externas.
 * 
 * Informar quantidade encontrada.
 * 
 * Não modificar nada.
 * 
 * ==================================================
 * 2. MAPA REAL DE IDENTIDADE
 * ==================================================
 * 
 * Auditar:
 * 
 * auth.users
 * → profiles
 * → people
 * → students
 * → guardians
 * 
 * Confirmar:
 * 
 * - user_id;
 * - people_id;
 * - student_id;
 * - guardian_id;
 * - FKs;
 * - UNIQUE;
 * - RLS.
 * 
 * Responder:
 * 
 * A mesma pessoa pode ser simultaneamente:
 * 
 * Student + Guardian?
 * 
 * Se sim, os dois papéis usam o MESMO `people_id`?
 * 
 * Existe algum caminho que cria Student sem People?
 * 
 * Existe algum caminho que cria Guardian sem People?
 * 
 * Existe algum caminho que cria People duplicado?
 * 
 * Existe algum caminho que cria dois Students para a mesma pessoa?
 * 
 * Existe algum caminho que cria dois Guardians para a mesma pessoa?
 * 
 * ==================================================
 * 3. AUTENTICAÇÃO E PRIMEIRO ACESSO
 * ==================================================
 * 
 * Auditar o fluxo:
 * 
 * MATRÍCULA SEM LOGIN
 * ↓
 * PREENCHIMENTO DO WIZARD
 * ↓
 * PAGAMENTO
 * ↓
 * WEBHOOK CONFIRMA
 * ↓
 * CONTA DO USUÁRIO
 * ↓
 * LOGIN
 * 
 * Verificar a implementação da regra:
 * 
 * EMAIL = LOGIN
 * 
 * CPF DO RESPONSÁVEL = SENHA INICIAL
 * 
 * Verificar:
 * 
 * - quando o usuário Auth é criado;
 * - quem cria;
 * - qual email é utilizado;
 * - qual CPF é utilizado;
 * - se a senha é realmente configurada;
 * - se existe first access;
 * - se existe troca de senha;
 * - se o usuário recebe orientação para login;
 * - se o sistema impede exposição do CPF;
 * - se existe risco de senha duplicada/insegura;
 * - se a criação da conta depende do pagamento.
 * 
 * NÃO implementar nada.
 * 
 * Se estiver apenas parcialmente implementado, marcar como P0/P1/P2.
 * 
 * ==================================================
 * 4. ÁREA DO ALUNO
 * ==================================================
 * 
 * Mapear todas as rotas da Área do Aluno.
 * 
 * Para cada tela identificar:
 * 
 * - rota;
 * - componente;
 * - query;
 * - tabela;
 * - filtro;
 * - ID utilizado;
 * - regra de acesso;
 * - RLS.
 * 
 * Verificar se a Área do Aluno identifica corretamente:
 * 
 * PEOPLE
 * ↓
 * STUDENT
 * ↓
 * ENROLLMENT
 * 
 * Verificar se um aluno consegue visualizar dados de outro aluno.
 * 
 * Verificar:
 * 
 * - perfil;
 * - dados pessoais;
 * - plano;
 * - matrícula;
 * - vencimento;
 * - pagamentos;
 * - frequência;
 * - turmas;
 * - graduação;
 * - faixa;
 * - grau;
 * - contratos;
 * - dependentes;
 * - responsável;
 * - biometria, quando aplicável.
 * 
 * ==================================================
 * 5. ÁREA ADMIN
 * ==================================================
 * 
 * Auditar TODOS os módulos administrativos.
 * 
 * Mapear:
 * 
 * - Dashboard;
 * - Alunos;
 * - Responsáveis;
 * - Matrículas;
 * - Planos;
 * - Turmas;
 * - Financeiro;
 * - Cobranças;
 * - Pagamentos;
 * - Frequência;
 * - Biometria;
 * - Contratos;
 * - Usuários;
 * - Identidades;
 * - Relatórios;
 * - Configurações.
 * 
 * Para cada módulo:
 * 
 * TELA
 * ↓
 * QUERY
 * ↓
 * SERVER FUNCTION
 * ↓
 * BANCO
 * ↓
 * RESULTADO
 * 
 * Verificar se o Admin consulta a mesma fonte de verdade utilizada pela Área do Aluno.
 * 
 * ==================================================
 * 6. ÁREA DO ALUNO × ADMIN
 * ==================================================
 * 
 * Esta é uma das partes mais importantes da auditoria.
 * 
 * Criar uma matriz:
 * 
 * | Dado | Banco | Admin | Área Aluno | Mesma fonte? | Status |
 * |---|---|---|---|---|---|
 * | Nome | | | | | |
 * | CPF | | | | | |
 * | Email | | | | | |
 * | Plano | | | | | |
 * | Ciclo | | | | | |
 * | Vencimento | | | | | |
 * | Status | | | | | |
 * | Matrícula | | | | | |
 * | Pagamento | | | | | |
 * | Frequência | | | | | |
 * | Turmas | | | | | |
 * | Faixa | | | | | |
 * | Grau | | | | | |
 * | Responsável | | | | | |
 * 
 * Identificar qualquer divergência.
 * 
 * ==================================================
 * 7. ADMIN ALTERA → ALUNO VÊ
 * ==================================================
 * 
 * Auditar logicamente:
 * 
 * Admin altera:
 * 
 * - plano;
 * - status;
 * - turma;
 * - telefone;
 * - email;
 * - faixa;
 * - grau;
 * - suspensão;
 * - frequência;
 * - dados cadastrais.
 * 
 * Verificar se a Área do Aluno consulta o dado atualizado.
 * 
 * Identificar:
 * 
 * - cache;
 * - estado local;
 * - dados duplicados;
 * - queries antigas;
 * - fontes paralelas.
 * 
 * ==================================================
 * 8. ALUNO ALTERA → ADMIN VÊ
 * ==================================================
 * 
 * Verificar alterações feitas pelo aluno/responsável:
 * 
 * - telefone;
 * - email;
 * - endereço;
 * - foto;
 * - dados pessoais;
 * - senha.
 * 
 * Confirmar onde são armazenados.
 * 
 * Confirmar qual tabela é a fonte oficial.
 * 
 * ==================================================
 * 9. MATRÍCULA COMPLETA
 * ==================================================
 * 
 * Auditar o wizard inteiro.
 * 
 * Fluxo:
 * 
 * QUEM IRÁ TREINAR?
 * → ADULTO
 * → KIDS
 * 
 * Depois:
 * 
 * DADOS
 * → RESPONSÁVEL
 * → PLANO
 * → VENCIMENTO
 * → TURMAS
 * → CONTRATO
 * → PAGAMENTO
 * 
 * Verificar todas as transições.
 * 
 * ==================================================
 * 10. GRADE OFICIAL
 * ==================================================
 * 
 * CONFIRMAR SEM ALTERAR:
 * 
 * ADULTO
 * 
 * SEGUNDA / QUARTA / SEXTA
 * 
 * 08:00 — KIMONO
 * 20:00 — KIMONO
 * 
 * TERÇA / QUINTA
 * 
 * 20:00 — GRAPPLING SEM KIMONO
 * 
 * KIDS
 * 
 * SEGUNDA / QUARTA / SEXTA
 * 
 * 09:30
 * 18:00
 * 19:00
 * 
 * TERÇA / QUINTA
 * 
 * 18:00
 * 19:00
 * 
 * IMPORTANTE:
 * 
 * NÃO EXISTE KIDS 20:00.
 * 
 * Grappling 20:00 é ADULTO.
 * 
 * Se o banco, frontend e regra de negócio divergirem, apenas RELATAR.
 * 
 * NÃO CORRIGIR.
 * 
 * ==================================================
 * 11. PLANO × FREQUÊNCIA
 * ==================================================
 * 
 * Confirmar:
 * 
 * Guerreiro = 2 dias/semana
 * 
 * Competidor = 3 dias/semana
 * 
 * Elite = ilimitado
 * 
 * Regra:
 * 
 * O crédito é DIA, não HORÁRIO.
 * 
 * Exemplo:
 * 
 * Segunda 08h = 1 dia.
 * 
 * Segunda 20h = continua 1 dia.
 * 
 * Terça = segundo dia.
 * 
 * O horário não pode consumir uma frequência adicional.
 * 
 * Verificar se:
 * 
 * - biometria;
 * - professor;
 * - Admin;
 * - Área do Aluno
 * 
 * usam a mesma regra.
 * 
 * ==================================================
 * 12. KIDS / FAMÍLIA
 * ==================================================
 * 
 * Auditar:
 * 
 * PEOPLE
 * ↓
 * GUARDIAN
 * ↓
 * GUARDIAN_STUDENTS
 * ↓
 * STUDENT
 * ↓
 * FAMILY_RELATIONSHIPS
 * 
 * Verificar:
 * 
 * - responsável com vários filhos;
 * - filho sem CPF;
 * - irmãos;
 * - gêmeos;
 * - retentativa;
 * - `forceNewChild`;
 * - `duplicateCandidates`.
 * 
 * Confirmar:
 * 
 * Nome + nascimento NÃO pode ser identidade global.
 * 
 * A identificação de Kids sem CPF deve estar limitada ao contexto familiar.
 * 
 * ==================================================
 * 13. RESPONSÁVEL = ALUNO
 * ==================================================
 * 
 * Testar logicamente o cenário:
 * 
 * Luiz é aluno.
 * 
 * Depois Luiz cadastra o filho.
 * 
 * Confirmar:
 * 
 * PEOPLE LUIZ
 * ├── STUDENT LUIZ
 * └── GUARDIAN LUIZ
 *       └── CHILD STUDENT
 * 
 * Não pode criar:
 * 
 * People Luiz 1
 * People Luiz 2
 * People Luiz 3
 * 
 * para a mesma pessoa.
 * 
 * ==================================================
 * 14. FINANCEIRO
 * ==================================================
 * 
 * Mapear:
 * 
 * STUDENT
 * ↓
 * ENROLLMENT
 * ↓
 * CHARGE
 * ↓
 * ASAAS CUSTOMER
 * ↓
 * ASAAS PAYMENT
 * ↓
 * PAYMENT EVENTS
 * 
 * Verificar:
 * 
 * - student_id;
 * - enrollment_id;
 * - charge_id;
 * - asaas_customer_id;
 * - asaas_payment_id;
 * - valores;
 * - ciclo;
 * - vencimento;
 * - taxa;
 * - status.
 * 
 * Confirmar se o valor mostrado ao cliente é o mesmo valor enviado ao Asaas.
 * 
 * ==================================================
 * 15. PIX
 * ==================================================
 * 
 * Auditar:
 * 
 * - QR Code;
 * - Copia e Cola;
 * - charge;
 * - asaas_payment_id;
 * - webhook;
 * - confirmação.
 * 
 * Fluxo esperado:
 * 
 * PIX GERADO
 * ↓
 * CHARGE PENDENTE
 * ↓
 * PAGAMENTO ASAAS
 * ↓
 * WEBHOOK
 * ↓
 * CHARGE PAGO
 * ↓
 * ENROLLMENT ATIVA
 * ↓
 * STUDENT ATIVO
 * 
 * Confirmar cada ligação.
 * 
 * ==================================================
 * 16. CARTÃO
 * ==================================================
 * 
 * Auditar o fluxo de cartão.
 * 
 * Confirmar:
 * 
 * - criação da cobrança;
 * - redirecionamento/checkout;
 * - confirmação;
 * - webhook;
 * - ativação.
 * 
 * Verificar se cartão e PIX usam a mesma fonte de verdade para ativação.
 * 
 * ==================================================
 * 17. WEBHOOK
 * ==================================================
 * 
 * Auditar:
 * 
 * - URL;
 * - método;
 * - autenticação;
 * - token;
 * - eventos;
 * - idempotência;
 * - payment_events;
 * - tratamento de duplicidade.
 * 
 * Eventos:
 * 
 * PAYMENT_RECEIVED
 * PAYMENT_CONFIRMED
 * PAYMENT_OVERDUE
 * PAYMENT_DELETED
 * PAYMENT_REFUNDED
 * 
 * Verificar se existe qualquer caminho que ativa aluno sem webhook.
 * 
 * ==================================================
 * 18. STATUS DO ALUNO
 * ==================================================
 * 
 * Mapear:
 * 
 * inativo
 * → ativo
 * → inadimplente
 * → suspenso
 * → cancelado
 * 
 * Para cada transição:
 * 
 * QUEM ALTERA?
 * QUAL EVENTO?
 * QUAL TABELA?
 * QUAL FUNÇÃO?
 * QUAL TRIGGER?
 * 
 * Identificar qualquer conflito entre:
 * 
 * Admin
 * Webhook
 * Triggers
 * Server Functions
 * 
 * ==================================================
 * 19. FREQUÊNCIA
 * ==================================================
 * 
 * Auditar duas fontes:
 * 
 * BIOMETRIA
 * 
 * e
 * 
 * PROFESSOR
 * 
 * Ambas precisam alimentar:
 * 
 * `attendance`
 * 
 * Verificar:
 * 
 * - student_id;
 * - class_id;
 * - attended_on;
 * - source;
 * - created_by;
 * - timezone;
 * - limite semanal.
 * 
 * Confirmar se a presença do professor entra na mesma contagem da biometria.
 * 
 * Se houver bypass, classificar.
 * 
 * ==================================================
 * 20. BIOMETRIA
 * ==================================================
 * 
 * Mapear:
 * 
 * STUDENT
 * ↓
 * FACIAL_PROFILE
 * ↓
 * CONSENT
 * ↓
 * TERMINAL
 * ↓
 * RECOGNITION
 * ↓
 * ATTENDANCE
 * 
 * Verificar:
 * 
 * - consentimento;
 * - student_id;
 * - status;
 * - horário;
 * - turma;
 * - frequência;
 * - timezone.
 * 
 * ==================================================
 * 21. TURMAS
 * ==================================================
 * 
 * Verificar:
 * 
 * - classes;
 * - class_enrollments;
 * - age_group;
 * - horários;
 * - preferências;
 * - vínculo com aluno.
 * 
 * Confirmar que:
 * 
 * Adulto só recebe grade adulto.
 * 
 * Kids só recebe grade Kids.
 * 
 * Nenhuma turma Kids 20h.
 * 
 * ==================================================
 * 22. CONTRATOS
 * ==================================================
 * 
 * Auditar:
 * 
 * - contract;
 * - contract_acceptances;
 * - student_id;
 * - accepted_by_user_id;
 * - accepted_name;
 * - timestamp;
 * - IP;
 * - User Agent.
 * 
 * Verificar se o contrato aceito pode ser consultado pelo Admin.
 * 
 * Verificar se o aluno consegue consultar o contrato correto.
 * 
 * ==================================================
 * 23. RLS E SEGURANÇA
 * ==================================================
 * 
 * Auditar todas as tabelas críticas.
 * 
 * Verificar:
 * 
 * Aluno A não acessa Aluno B.
 * 
 * Guardian não acessa outra família.
 * 
 * Professor não acessa financeiro administrativo.
 * 
 * Staff respeita permissões.
 * 
 * Admin possui acesso esperado.
 * 
 * Secrets permanecem server-side.
 * 
 * Não executar alterações.
 * 
 * ==================================================
 * 24. ÓRFÃOS
 * ==================================================
 * 
 * Consultar:
 * 
 * - students sem people;
 * - guardians sem people;
 * - students sem enrollment;
 * - enrollment sem student;
 * - charge sem enrollment;
 * - charge sem student;
 * - attendance sem student;
 * - facial_profile sem student;
 * - guardian_students inválidos;
 * - family_relationships inválidos;
 * - payment_events sem charge;
 * - people sem papel;
 * - profiles sem auth;
 * - auth sem profile;
 * - roles sem usuário.
 * 
 * Classificar cada ocorrência.
 * 
 * ==================================================
 * 25. DUPLICIDADES
 * ==================================================
 * 
 * Pesquisar:
 * 
 * - CPF;
 * - user_id;
 * - people_id;
 * - student_id;
 * - guardian_id;
 * - asaas_customer_id;
 * - asaas_payment_id;
 * - enrollment;
 * - charge.
 * 
 * NÃO usar nome isoladamente como identidade.
 * 
 * ==================================================
 * 26. TESTES DE FLUXO — SOMENTE SIMULAÇÃO LÓGICA
 * ==================================================
 * 
 * NÃO criar registros.
 * 
 * NÃO alterar banco.
 * 
 * Rastrear pelo código:
 * 
 * A) Adulto inicia matrícula.
 * 
 * B) Adulto conclui matrícula.
 * 
 * C) PIX é gerado.
 * 
 * D) PIX é pago.
 * 
 * E) Webhook chega.
 * 
 * F) Aluno é ativado.
 * 
 * G) Aluno entra na Área do Aluno.
 * 
 * H) Admin abre o aluno.
 * 
 * I) Admin altera alguma informação.
 * 
 * J) Aluno consulta novamente.
 * 
 * K) Professor registra presença.
 * 
 * L) Biometria registra presença.
 * 
 * M) Frequência aparece para aluno.
 * 
 * N) Responsável cadastra filho.
 * 
 * O) Responsável cadastra segundo filho.
 * 
 * P) Responsável tenta cadastrar o mesmo filho novamente.
 * 
 * Q) Webhook chega duas vezes.
 * 
 * R) Pagamento falha.
 * 
 * S) Pagamento atrasa.
 * 
 * Para cada cenário informar:
 * 
 * ENTRADA
 * ↓
 * IDENTIDADE
 * ↓
 * BANCO
 * ↓
 * FINANCEIRO
 * ↓
 * STATUS
 * ↓
 * ÁREA ALUNO
 * ↓
 * ADMIN
 * 
 * ==================================================
 * 27. MAPA DE FONTE DA VERDADE
 * ==================================================
 * 
 * Definir qual é a fonte oficial de cada informação:
 * 
 * IDENTIDADE = ?
 * 
 * ALUNO = ?
 * 
 * RESPONSÁVEL = ?
 * 
 * PLANO = ?
 * 
 * MATRÍCULA = ?
 * 
 * COBRANÇA = ?
 * 
 * PAGAMENTO = ?
 * 
 * PRESENÇA = ?
 * 
 * BIOMETRIA = ?
 * 
 * TURMA = ?
 * 
 * CONTRATO = ?
 * 
 * AUTENTICAÇÃO = ?
 * 
 * PERMISSÃO = ?
 * 
 * Se houver duas fontes para o mesmo dado, apontar.
 * 
 * ==================================================
 * 28. MATRIZ DE CONEXÃO
 * ==================================================
 * 
 * Criar:
 * 
 * | Sistema | Banco | Admin | Aluno | Financeiro | Biometria | Status | Conectado? |
 * |---|---|---|---|---|---|---|---|
 * | Identidade | | | | | | | |
 * | Matrícula | | | | | | | |
 * | Plano | | | | | | | |
 * | Pagamento | | | | | | | |
 * | Frequência | | | | | | | |
 * | Turmas | | | | | | | |
 * | Kids | | | | | | | |
 * | Contrato | | | | | | | |
 * 
 * ==================================================
 * 29. CLASSIFICAÇÃO
 * ==================================================
 * 
 * 🔴 P0
 * Falha crítica, corrupção de identidade, dinheiro ou segurança.
 * 
 * 🟠 P1
 * Risco alto antes de operação real em escala.
 * 
 * 🟡 P2
 * Falha funcional, UX ou inconsistência.
 * 
 * 🔵 P3
 * Melhoria técnica.
 * 
 * ⚪ NÃO IMPLEMENTADO.
 * 
 * ==================================================
 * 30. RELATÓRIO FINAL
 * ==================================================
 * 
 * ENTREGAR EXCLUSIVAMENTE NO CHAT.
 * 
 * Estrutura obrigatória:
 * 
 * # AUDITORIA FORENSE 360°
 * 
 * ## 1. Resumo executivo
 * 
 * ## 2. Inventário do sistema
 * 
 * ## 3. Mapa real de identidade
 * 
 * ## 4. Autenticação
 * 
 * ## 5. Área do Aluno
 * 
 * ## 6. Área Admin
 * 
 * ## 7. Área Aluno × Admin
 * 
 * ## 8. Matrícula
 * 
 * ## 9. Kids/Família
 * 
 * ## 10. Planos e frequência
 * 
 * ## 11. Financeiro
 * 
 * ## 12. PIX
 * 
 * ## 13. Cartão
 * 
 * ## 14. Asaas
 * 
 * ## 15. Webhook
 * 
 * ## 16. Status do aluno
 * 
 * ## 17. Turmas
 * 
 * ## 18. Frequência
 * 
 * ## 19. Biometria
 * 
 * ## 20. Contratos
 * 
 * ## 21. RLS e segurança
 * 
 * ## 22. Órfãos
 * 
 * ## 23. Duplicidades
 * 
 * ## 24. Fonte única da verdade
 * 
 * ## 25. Matriz Área Aluno × Admin
 * 
 * ## 26. Testes lógicos A–S
 * 
 * ## 27. P0
 * 
 * ## 28. P1
 * 
 * ## 29. P2
 * 
 * ## 30. P3
 * 
 * ## 31. NÃO IMPLEMENTADO
 * 
 * ## 32. O que está 100% conectado
 * 
 * ## 33. O que está parcialmente conectado
 * 
 * ## 34. O que NÃO está conectado
 * 
 * ## 35. Pontas soltas
 * 
 * ## 36. Próximo passo recomendado
 * 
 * ==================================================
 * REGRA FINAL
 * ==================================================
 * 
 * NÃO CORRIGIR.
 * 
 * NÃO IMPLEMENTAR.
 * 
 * NÃO ALTERAR.
 * 
 * NÃO PUBLICAR.
 * 
 * NÃO EXECUTAR MIGRATION.
 * 
 * NÃO EXECUTAR INSERT/UPDATE/DELETE.
 * 
 * NÃO ALTERAR LANDING PAGE.
 * 
 * NÃO ALTERAR ASAAS.
 * 
 * NÃO ALTERAR WEBHOOK.
 * 
 * NÃO ALTERAR AUTH.
 * 
 * Apenas investigar e entregar o relatório no chat.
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