# CLAUDE.md — Checkmat Hub / Progressive BJJ

Guia técnico curto. Contexto, decisões e estado ficam em `HANDOVER.md`; o desenho da biometria,
em `docs/superpowers/specs/2026-11-02-reconhecimento-facial-vps-design.md`.

## Comandos

```bash
bun install            # dependências (usa bun.lock)
bun run dev            # http://localhost:8080
bun run test           # vitest (src/**/*.test.ts)  <- portão, junto com tsc e build
bunx tsc --noEmit      # tipos (deve sair limpo)
bun run lint           # eslint: ~3000 erros PRE-EXISTENTES (prettier); só exigir zero novos nos arquivos tocados
bun run build          # build padrão do Lovable (alvo Cloudflare)
bash scripts/deploy-vps.sh   # build Node + envio + restart na VPS, com rollback automático
```

## Estrutura

TanStack Start (React 19, SSR) + Supabase. Rotas por arquivo em `src/routes`
(`_authenticated` → `_staff` / `_admin`). Regras de negócio em `src/services`
(`*.functions.ts` = server functions; `*.server.ts` = só servidor). Autorização real é do banco (RLS).

## Armadilhas

- **Lovable.** Projeto conectado: nunca reescrever histórico publicado; commits no branch conectado sincronizam
  com o editor. Não editar `vite.config.ts` para o deploy na VPS — o preset do Nitro é trocado por
  `NITRO_PRESET=node-server` só no build do script.
- **Node 22+ no servidor.** `supabase-js` exige WebSocket nativo; no Node 20 qualquer rota que cria o cliente
  no SSR (ex.: `/terminal`) dá 500. A VPS usa um Node 22 próprio em `~/portal/node` (o do sistema é 20 e serve
  outros projetos — não mexer).
- **`tslib` externo.** O build não embute `tslib` e a VPS não tem npm; o script de deploy copia de `node_modules`.
- **Node 25 mascara bugs.** Local (Node 25) tem `localStorage` global e passa onde a VPS falha; sempre testar na VPS.
- **Segredos só no servidor.** `~/portal/.env` na VPS (`SUPABASE_SERVICE_ROLE_KEY`, `ASAAS_API_KEY`,
  `ASAAS_WEBHOOK_TOKEN`). O deploy nunca sobrescreve esse arquivo. Nada disso vai para o chat nem para o git.
- **Biometria.** O reconhecimento roda no serviço `facial-vps` (repo `C:\Users\darkp\Documents\totem\facial-vps`). O portal
  só fala com ele em `*.server.ts` (`vps-client.server.ts`) e na rota `/api/public/facial-match` (segredo `FACIAL_SHARED_SECRET`).
  A regra de presença é uma só: `src/services/facial-attendance.server.ts`. Datas sempre por `src/lib/brt.ts` (nunca
  `new Date(toLocaleString)`: erra a semana quando o servidor não está em Brasília).
- **Não reintroduzir** server functions que usem `supabaseAdmin` sem autenticação (o `face-api.js` antigo tinha duas).
- **Texto do termo** em `src/lib/biometric-term.ts` (versionado); a página de auditoria e o rodapé do terminal dizem que a
  imagem trafega para o servidor e não é guardada, EXCETO o recorte de quem não é reconhecido (guardado até 24 h, `facial-vps/app/vps/desconhecidos.py`) — se isso mudar, mudar os três.
- **Migrations** só se aplicam pelo Lovable/Supabase; `types.ts` é gerado e foi editado à mão para `rostos`/`engine` e `notificacoes`/`marcar_aviso_lido` até lá.
- **Avisos de cobrança** (desenho em `docs/superpowers/specs/2026-11-02-avisos-e-cobranca-design.md`). Regras puras em
  `src/lib/avisos/` (régua, janela 08–20h BRT, rótulos); geração, envio e aviso a professores em `src/services/avisos/`;
  provedores em `src/services/avisos/canais/`. Fila = tabela `notificacoes`; a **chave única é a idempotência**: nunca
  inserir aviso sem `chave`. Um timer systemd no nexus (`deploy/avisos.timer`, a cada 15 min) chama
  `POST /api/internal/avisos/processar` (segredo `AVISOS_CRON_SECRET`; recusa `X-Forwarded-For`/`Forwarded`; o Caddy responde 404
  a `/api/internal/*`). Provedores por env, padrão `desligado`: `WHATSAPP_PROVIDER` (`evolution`|`meta`), `EMAIL_PROVIDER`
  (`resend`); nomes em `deploy/env.avisos.exemplo`. Aviso expirado nunca sai (evita inundar ao ligar um provedor).
- **Avisar um aluno** (qualquer funcionalidade): use `enfileirarAvisoAoAluno` (`src/services/avisos/enfileirar.server.ts`). Ele resolve o
  destinatário (maior: o aluno; menor: os responsáveis), monta o texto pelo modelo em `whatsapp_templates` (chave = `TipoAviso`) e grava na
  fila de forma idempotente (`tipo:evento:destinatário:canal`). Tipo novo = migration (constraint de `notificacoes.tipo`), `TipoAviso`,
  `ASSUNTO`, `rotuloTipo`, `PARAMETROS_META` (o TypeScript obriga a completar os quatro), modelo em `whatsapp_templates`.
- **Autocadastro (`/matricula`)**: o aluno recém-cadastrado NÃO tem login, e a RLS de `charges` só libera administração e dono autenticado;
  por isso a espera do PIX consulta o servidor (`consultarPagamentoMatriculaFn`, devolve só o status, pelo id do pagamento do Asaas) e repete a cada 4 s.
  Nunca leia `charges` direto no cliente nessa tela. Primeira cobrança paga → boas-vindas (`matricula_confirmada`, 1 por matrícula, nunca falha a
  ativação). `PUBLIC_SITE_URL` (servidor) entra no texto. Cartaz com QR: rota aberta `/cartaz-matricula`.
- **Presença tem UMA regra** (`registrarPresencaFacial`, com `origem: "facial" | "geo"`): o check-in por geolocalização só dispensa perfil facial/consentimento;
  turma, horário, limite semanal, duplicidade e `PRESENCA_COM_PENDENCIA` são os mesmos. Posição da academia em `academy_settings` (sem ela o check-in fica desligado).
- **Ausência**: terceira fase de `processarAvisos`, só 08:00–09:00 BRT, entre 7 e 60 dias (`DIAS_MAXIMOS_DE_AUSENCIA`), um aviso por episódio.
- **Em massa** (`/produtos`, `/graduacao`): resultado SEMPRE por aluno (falha de um não para os outros); cobrança de produto fica ligada à matrícula `ativa` e
  entra na régua; índice único `charges (product_id, student_id)` impede cobrar duas vezes. Graduação em massa usa o cliente de serviço depois de checar o papel.
- **Recados** (`/recados` + modal em `_authenticated/route.tsx`): a RLS só deixa a administração gerir; quem LÊ passa por server function que só devolve o que se aplica à pessoa.
- **Aluno em atraso na biometria**: a presença é registrada normalmente com status `PRESENCA_COM_PENDENCIA`; o terminal mostra
  "Procure um professor" sem motivo, e professor/administração recebem aviso. **Nenhum texto para professor ou para a tela leva valor.**
- **Matrícula**: o enum real de `enrollments.status` é `pendente|ativa|suspensa|cancelada|encerrada`. O motor financeiro compara com
  `inadimplente`/`aguardando_pagamento`, que não existem; na prática só `ativa` conta (a régua também).
- **`fakeSupabase`** (`src/test/fake-supabase.ts`) devolve a mesma resposta por tabela e ignora filtros: teste filtros pelos
  argumentos em `chamadas`; para a mesma tabela responder diferente (listagem × `update`), passe uma função em vez do objeto.
- **PIX Automático** (`src/lib/pix-automatico.ts`, legenda em `components/matricula/LegendaPixAutomatico.tsx`): a matrícula cria a autorização no Asaas
  (`createPixAutomaticAuthorization`, QR do 1º pagamento = autorização) e guarda `enrollments.pix_automatic_authorization_id/status`. O webhook ativa
  (`PIX_AUTOMATIC_RECURRING_AUTHORIZATION_*`) e a geração de mensalidades só liga a cobrança à autorização quando ela está `ativa`, com janela de 10 dias
  (limite do Asaas: 2–10 dias úteis). Os eventos precisam estar marcados no webhook do painel do Asaas. Nunca testado contra o Asaas real: validar no sandbox.
- **Taxa de matrícula única** (`planoDeEntrada` em `src/lib/billing.ts`): dia de vencimento ainda neste mês (hoje vale) → 1ª cobrança é a mensalidade, sem taxa; dia que já passou → 1ª cobrança é SÓ a taxa de R$ 80 (vence hoje, descrição começa com `PREFIXO_TAXA_MATRICULA`) e a 1ª mensalidade vem no dia escolhido do mês seguinte (o gerador a cria a partir da última cobrança; a taxa não conta como parcela do ciclo). Cupom não vale nesse caso. Substitui a antiga regra dos 10 dias.
- **Cupom de matrícula** (`src/lib/cupom.ts`, `src/services/cupom.server.ts`, tela `/cupons`): vale SÓ na 1ª mensalidade (a taxa de matrícula não recebe desconto;
  as seguintes saem por `monthly_amount`); 1ª cobrança nunca abaixo de R$ 5. O desconto é recalculado no servidor no checkout (o navegador só manda o código);
  um uso por CPF (`cupom_usos` único) e limite de usos reservado de forma atômica (`reservar_cupom`); se a cobrança falha, `liberarCupom` devolve a vaga.
- **Leads** (`src/services/leads.server.ts`, tela `/oportunidades`, tabela `leads`): matrícula `pendente` há mais de 30 min vira lead `cadastro_incompleto` (fase do timer,
  `capturarLeads: true` só na rota interna); ao pagar, `activateEnrollmentAfterPayment` e o timer o convertem. Aula experimental cria lead `aula_experimental`.
- **Aula experimental** (`/aula-experimental` pública, `/experimentais` para equipe; `src/lib/experimental.ts`, `src/services/experimental.server.ts`): grade vem das `classes`
  ativas (14 dias, 2 h de antecedência, 5 vagas por turma/dia). Avisos pela fila `notificacoes` com `destinatario_tipo = 'lead'` e `experimental_id`: confirmação (aluno e
  professor), lembrete 1 h antes (aluno e professor) e "como foi?" no dia seguinte às 10 h. `enviarPendentes` deixa sair confirmação e lembrete FORA da janela 08–20 h
  (uma aula das 6 h se perderia); o "como foi?" respeita a janela. Sem professor na turma: professores ativos com telefone, depois o WhatsApp da academia. Modelos editáveis
  em `whatsapp_templates` (`experimental_*`). Marcar `faltou`/`cancelada`/`matriculou` cancela os avisos que perderam o sentido. Rotas públicas com limite por IP e por telefone.
- **+Progressive Shop** (`/loja`, `/loja/$slug`, admin em `/loja-admin`; `src/lib/loja.ts`, `src/services/loja.server.ts`, tabelas `loja_*`): loja pública, retirada na academia (ou entrega em casa pela YouDraw), só PIX.
  Separada de `products` (itens cobrados dos alunos). O visitante nunca fala com o banco: vitrine e pedido passam por server functions (service role); RLS das `loja_*` é só administração.
  Preço, ativo e estoque (`esgotado`, `tamanhos_esgotados`) são SEMPRE relidos no servidor (`validarItens`); o carrinho do navegador (`loja-carrinho.ts`) só guarda o que mostrar.
  Pedido nunca entra em `charges`: o PIX leva `externalReference = loja:<id>` e o webhook trata em `tratarEventoLoja` antes das mensalidades. Se o Asaas falha, o pedido é apagado.
  Fotos: JPEG reduzido no navegador, guardado em `loja_imagens.dados` e servido por `/api/public/loja-imagem/<id>` (cache imutável). Entrega em casa: ver **YouDraw** abaixo. Faturamento da loja (aba "faturamento" em `/loja-admin`, `resumirFaturamento`) soma só `loja_pedidos` pagos pela data do pagamento (BRT); mesma conta Asaas, separação é interna (nunca misturar com `charges`).
- **Aviso ao dono da loja** (`src/lib/loja-aviso.ts`, `src/services/loja-aviso.server.ts`, chamado por `tratarEventoLoja`): quando um pedido da loja vira `pago` (1ª vez; webhook repetido não repete), o dono recebe WhatsApp com quem comprou, os itens, o total e o que fazer (entrega em casa: repassar o custo à YouDraw; retirada: separar). Sai DEPOIS da tentativa de criar o pedido na YouDraw, então já diz se ele foi criado e o custo. Usa o WhatsApp da cobrança (Evolution), 3 tentativas, falha só vira log. Número padrão do dono no código; `LOJA_AVISO_WHATSAPP` troca, `desligado` apaga. Sem fila/migration: se o WhatsApp estiver fora do ar nas 3 tentativas, o aviso se perde (o pedido continua em /loja-admin > Pedidos).
- **Troca de forma de pagamento** (`src/services/forma-pagamento.server.ts`; aluno em `/regularizacao`, administração na ficha do aluno, `FormaPagamentoAdmin`): parcelas futuras já criadas como PIX (anual tem 12) não mudam sozinhas, então `reprogramarCobrancasFuturas` as apaga (banco primeiro, depois Asaas) e o gerador as recria na forma nova (cartão: no dia; PIX Automático: até 10 dias antes). Nunca cobra parcela futura adiantado. PIX Automático em matrícula existente (`iniciarPixAutomatico`): o QR da autorização paga a próxima mensalidade em aberto, marcada em `charges.notes` (`MARCA_QR_PIX_AUTOMATICO`); nada é desfeito antes de pagar. O webhook liga o pagamento (`vincularTrocaParaPixAutomatico`, apaga o PIX antigo) e, na ativação, reprograma as futuras. Descrição do QR Code no Asaas: máximo 37 caracteres. Nunca testado contra o Asaas real.
- **Wellhub** (`/wellhub` só administração; `src/lib/wellhub.ts`, `src/services/wellhub.server.ts`, rota `/api/public/wellhub-webhook`, tabelas `wellhub_turmas` e `wellhub_agendamentos`): o Wellhub chama o portal com avisos assinados
  (`X-Gympass-Signature` = HMAC-SHA1 hex do corpo bruto, segredo `WELLHUB_WEBHOOK_SECRET`; sem segredo a rota responde 503). O serviço só grava (idempotente por `evento_id`) e enfileira o aviso `wellhub_professor`
  (WhatsApp + painel, mesmo destinatário da aula experimental: `destinosDoProfessor`); prazo do Wellhub é 1 s. Leitura do corpo é TOLERANTE (`interpretarEvento`): formato de `event_data` não é público por inteiro, o corpo vai inteiro em `payload`.
  NÃO está ligado: publicar a grade e CONFIRMAR o agendamento (parceiro tem 15 min, senão o Wellhub recusa) pela Booking API (`WELLHUB_API_TOKEN`). Academia: ID 857420, produto 963933; a unidade estava integrada ao Next Fit e precisa trocar o integrador. Nunca testado contra o Wellhub real.
- **Matrícula em massa** (`/matricula-massa`, só administração; `src/lib/matricula-massa.ts`, `src/services/matricula-massa.{functions,server}.ts`): lista colada (`;` ou TAB), revalidada no servidor; cada linha é independente (erro de uma não para as outras) e desfaz o que criou se falhar. SEM taxa de matrícula e o dia de vencimento vai para DEZEMBRO (`vencimentoDeDezembro`); aluno entra `ativo`, cobrança `pendente`. Quem já tem matrícula aberta é recusado (reenviar a lista não duplica). A isenção de taxa individual (`semTaxa`) existe só em `processAdminEnrollment` (exige admin); o autocadastro público nunca a recebe. Nunca testado contra o Asaas real (opção PIX).
- **Repasse do Asaas para a conta PJ** (`src/lib/repasse.ts`, `src/services/repasse.server.ts`, rota `/api/public/asaas-validacao-saque`, tabelas `repasses` e `repasse_recebimentos`, env em `deploy/env.repasse.exemplo`): a conta do Asaas é COMPARTILHADA com outros projetos, então o repasse leva SÓ a soma do livro-caixa (valor líquido de cada `PAYMENT_RECEIVED` com status `RECEIVED`, anotado no webhook; baixa manual e cartão não liberado ficam de fora). Dias 6, 11, 16, 21 e 26 depois das 09:00 de Brasília, dentro do timer de avisos (fase com erro isolado); `repasses.data_ref` único + reserva atômica do livro-caixa antes do Pix impedem repasse duplicado; falha devolve o dinheiro ao livro-caixa (3 tentativas). O Asaas só libera o saque depois que o portal aprova (`decidirSaque`: externalReference = id do repasse, valor = repasse = soma do livro, chave = configurada); o mecanismo vale para a CONTA toda (recusa qualquer outro saque por API). Padrão DESLIGADO (`REPASSE_LIGADO=sim` + chave). A chave de API atual NÃO tem permissão de saque (403): criar no painel do Asaas. Nunca testado contra o Asaas real. Estornos de pagamento já repassado só aparecem no log.
- **YouDraw (print on demand, entrega em casa)** (`src/lib/youdraw.ts`, `src/services/youdraw.server.ts`, rota `/api/public/youdraw-webhook`, migration `20261123100000_loja_youdraw.sql`, env em `deploy/env.youdraw.exemplo`): produto da loja com `youdraw_skus` (tamanho -> SKU; cada produto = uma cor) é fabricado e entregue pela YouDraw; o cliente nunca vê a YouDraw (paga a Progressive no Asaas; e-mail do cliente NÃO vai para a YouDraw). Checkout pede endereço e cota o frete (`cotarFreteLojaFn`, informativo); `criarPedido` RECOTA no servidor e soma ao PIX. Itens sem SKU continuam retirada. PIX pago → `tratarEventoLoja` chama `enviarPedidoParaYouDraw` (Idempotency-Key = `loja_pedidos.youdraw_chave`, fixa: reenviar nunca duplica; falha fica em `youdraw_erro` e NUNCA derruba o webhook do Asaas; botão "Enviar para a YouDraw" no `/loja-admin`). O pedido nasce `pending_payment` na YouDraw: alguém paga no painel da YouDraw (Pix pela API exige liberação da YouDraw). Avisos assinados (`X-YouDraw-Signature` = `v1=` HMAC-SHA256 de `timestamp.corpo`, ±5 min, segredo `YOUDRAW_WEBHOOK_SECRET`; sem segredo responde 503), idempotentes por `youdraw_eventos.entrega_id`; status nunca volta (aviso atrasado); `delivered` → pedido `entregue`. Rastreio vai ao cliente pelo botão "Enviar rastreio" (WhatsApp, texto com a marca da Progressive). Não há sandbox na YouDraw: todo pedido da API é real. Nunca testado contra a YouDraw real.
- **Checkmat Quest** (aba `/checkmat-quest`, administração em `/quest-admin`; `src/lib/checkmat-quest.ts`, `src/lib/quest-desafios.ts`, `src/services/checkmat-quest.server.ts`, `src/services/quest-desafios.{server,functions}.ts`, `src/components/quest/`): gamificação DENTRO do portal, sem outro login, cadastro ou presença. Mascote Frenzy em `public/checkmat-quest/frenzy.webp`.
  **GÁS** = extrato `gas_extrato` (migration `20261205100000`): 10 por presença, creditado por GATILHO em `attendance` (todo caminho de presença, sem mexer nele); `chave` única = idempotência (`creditar_gas`); nunca bloqueia a presença; apagar presença estorna. `attendance` tem UNIQUE (aluno, dia): 1 presença (10 GÁS) por dia, não por aula.
  Sem a migration a tela cai para a conta pelas presenças (`tabelaAusente`). **Desafios Kids** (migration `20261205110000`): `quest_config/tarefas/desafios/aprovacoes`; um por criança por dia (UNIQUE), gerado pelo timer de avisos (fase `gerarDesafiosEAvisar`, aviso `quest_desafio` aos responsáveis) e, de reserva, ao abrir a tela. **TOKEN** = 4 últimos dígitos do telefone do RESPONSÁVEL, conferido só no servidor (nunca gerado, enviado, gravado ou exibido; nunca chamar de "senha"); 5 erros em 15 min bloqueiam; a recompensa passa por `aprovar_desafio` (atômica, uma vez). Não é autenticação forte.
  **Graduação no Quest (Fase 4)** (`src/lib/graduacao/ciclo.ts`, `src/services/graduacao-quest.{server,functions}.ts`, `CartaoDeGraduacao`, `ProntosParaAvaliar`): **1 grau a cada ciclo de 4 meses, 4 graus por faixa**; com 4 graus, mais um ciclo leva à AVALIAÇÃO da próxima faixa (preta/faixa final não tem ciclo). O ciclo conta da última graduação (`graduations`), senão da matrícula, senão do cadastro; presenças do ciclo são só informativas (sem meta). O fim do ciclo NUNCA gradua: só marca "pronto para avaliar". Quem confirma é a administração ou o professor com a permissão `graduar` (`exigirPermissaoDoUsuario`), por `confirmarGraduacao` → `graduarEmLote` (histórico com `awarded_by`, aviso `graduacao`, data de hoje em BRT). O servidor recalcula o passo seguinte e só grava se for igual ao `esperado` que o professor viu (clique repetido ou outro professor = recusa, não duplica); nunca pula etapa. Sem migration. Comemoração de grau/faixa novo guarda o último estado visto no `localStorage` do navegador (só festa).
  **Medalhas (Fase 5)** (migration `20261205120000_quest_medalhas.sql`; `src/lib/quest-medalhas.ts`, `src/services/quest-medalhas.{server,functions}.ts`, `ColecaoDeMedalhas`, `MedalhasAdmin` em `/quest-admin`): tabelas `quest_medalhas` (catálogo editável: critério `presencas_total|sequencia_semanas|desafios_aprovados|presencas_no_mes|graduacoes|manual`, raridade, perfil kids/adulto/todos, `gas_recompensa` padrão 0, imagem opcional só https ou `/caminho`) e `quest_conquistas` (UNIQUE aluno+medalha = idempotência; `origem` automatica|manual e `concedida_por`). Medalha é RECONHECIMENTO: nunca mexe em faixa, grau nem presença. A concessão automática roda ao abrir o Quest (`medalhasDoAluno`, dentro de `questDoUsuario`): conta pelo histórico (maior sequência de semanas e melhor mês, que não se perdem), credita o GÁS de recompensa ANTES de gravar a conquista (chave `medalha:<medalha>:<aluno>`, idempotente) e marca `nova` só na consulta que gravou (a tela comemora uma vez). Falha ao conceder nunca derruba a tela. Escrita só pelo servidor: o navegador não insere conquista (RLS só lê para admin); a concessão manual (`concederMedalhaFn`) exige administração e grava quem concedeu. Sem a migration a seção mostra "em breve". Medalhas Kids (desafios) só aparecem para crianças.
