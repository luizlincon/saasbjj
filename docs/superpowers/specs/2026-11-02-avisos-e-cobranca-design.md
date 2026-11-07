# Avisos e cobrança multicanal — desenho (etapa 1)

Data: 2026-11-02. Autor: Luis (decisões) + Claude (redação). Estado: **aprovado e implementado, ainda não publicado** (falta a migration; ver `HANDOVER.md`).

## Intenção

O item principal do Luis: **nunca deixar o cliente desassistido** em relação ao pagamento. Todo aluno recebe, por
**WhatsApp e e-mail**, com o **link de pagamento**:

1. um aviso **1 dia antes** do vencimento;
2. um aviso **no dia** do vencimento;
3. um aviso **no instante em que a cobrança vira atraso**, e lembretes enquanto durar o atraso.

Além disso, quando um aluno **em atraso** passa na biometria da recepção, a **presença é registrada normalmente**, a tela
mostra uma mensagem pedindo que ele **procure um professor** (sem dizer o motivo) e os **professores da turma são avisados**.

Esta é a etapa 1 de 5 do pedido original. As demais (autocadastro pago, frequência/evolução de faixa/ausência/geolocalização,
operações em massa, recado temporário em modal) têm desenho próprio depois. Os canais criados aqui serão reaproveitados por elas
(ex.: aviso de ausência de mais de 1 semana).

## Objetivos

- Régua automática de cobrança, sem ninguém clicar.
- Dois canais de WhatsApp implementados e trocáveis por configuração (Evolution API e WhatsApp Cloud API da Meta), e um canal de
  e-mail. **Nenhum fica ligado até o Luis configurar**: o padrão é "desligado" e o sistema funciona assim, sem perder nada.
- Registro de cada aviso (enviado, falhou, por quê), visível para a administração.
- Aviso aos professores quando aluno em atraso chega na turma.

## Relação com as notificações nativas do Asaas

**Decisão do Luis: as notificações nativas do Asaas continuam ligadas.** O aluno pode então receber o aviso do Asaas e o do
portal. Isso é aceito: o Asaas é um segundo canal independente (se a régua do portal falhar, ele ainda avisa). O anti-objetivo
"mensagem duplicada" vale para **as mensagens do portal entre si**; o portal não tenta coordenar com o Asaas e não altera
`notificationDisabled` ao criar clientes.

## Não-objetivos

- Receber ou responder mensagens (sem chatbot).
- Editor novo de modelos de mensagem: reaproveita `whatsapp_templates`.
- Obter o número de WhatsApp, a conta Meta ou o domínio de e-mail: são do Luis.
- Mudar a regra de presença, o motor financeiro ou o bloqueio por matrícula vencida/cancelada.
- Cobrança de quem não tem `charges` no Asaas (a régua trabalha sobre `charges`).

## Anti-objetivos (se acontecer, falhou mesmo "funcionando")

- Mensagem **duplicada** ao mesmo aluno pelo mesmo evento (job rodando 2×, retry, webhook repetido).
- Cobrança enviada a quem **já pagou** ou teve a cobrança cancelada.
- **Inundar** todo mundo com avisos velhos no dia em que o provedor for ligado.
- Inadimplência exposta na tela da turma (a mensagem do terminal não cita pagamento, dívida nem valor).
- **Valores em dinheiro** nas mensagens aos professores (política já existente: professor não vê valores).
- Mensagem de madrugada.
- Aviso de menor de idade indo para o número errado.
- Um canal fora do ar deixar o cliente sem nenhum aviso.

## Como funciona

### Fila de avisos (`notificacoes`)

Tabela nova, escrita só pelo servidor (service role), lida pela administração (RLS). Uma linha por (aviso, destinatário, canal).
Campos: tipo, canal (`whatsapp`, `email`, `painel`), destinatário (aluno, responsável ou professor), destino (telefone/e-mail),
`charge_id`, modelo usado, texto já montado, `status`, tentativas, próxima tentativa, erro, `enviar_apos`, `expira_em`, e uma
**chave de idempotência única** (ex.: `lembrete_vespera:<charge>:<canal>`) — é ela que impede duplicata.

Status: `pendente`, `enviada`, `falhou`, `cancelada` (cobrança paga/cancelada antes do envio), `expirada`, `sem_destino`
(aluno sem telefone/e-mail para aquele canal), `lida` (só `painel`).

### Régua

Roda a cada 15 min: um timer systemd de usuário no `nexus` chama uma rota interna do portal
(`POST /api/internal/avisos/processar`, segredo longo `AVISOS_CRON_SECRET`, comparado em tempo constante). Atrás do Funnel/Caddy
todo acesso externo também chega como 127.0.0.1, então **o segredo é o controle**; como reforço, a rota recusa qualquer requisição
que traga `X-Forwarded-For`/`Forwarded` (o timer local chama direto, sem esses cabeçalhos). A rota (1) **gera** os avisos devidos
e (2) **envia** os pendentes.

| Situação da cobrança (`charges`) | Aviso | Quando |
|---|---|---|
| `pendente`, vence amanhã | `lembrete_vespera` | dia anterior, a partir de 08:00 |
| `pendente`, vence hoje | `vencimento` | dia do vencimento, a partir de 08:00 |
| vencida: `status = vencido` **ou** `pendente` com `due_date` < hoje (mesma regra do motor financeiro) | `atraso` | na hora (respeitando a janela abaixo) |
| continua vencida | `atraso` (lembrete) | dias 3 e 7 de atraso; depois disso só aparece para a administração |

- **Gatilho do atraso:** a fonte da verdade é a regra acima, avaliada pela varredura de 15 min. O webhook `PAYMENT_OVERDUE`
  só **acelera**: depois de marcar `vencido`, ele dispara a geração para aquela cobrança. Os dois caminhos usam a **mesma chave de
  idempotência** (`atraso:<charge>:<n>:<destinatário>:<canal>`, com `n` = 0 na primeira, 3 e 7 nos lembretes), então webhook repetido,
  webhook perdido ou varredura simultânea nunca duplicam.
- **Quem entra na régua:** cobranças de matrícula `ativa` de aluno `ativo` ou `inadimplente`. (O enum real de `enrollments.status` é
  `pendente|ativa|suspensa|cancelada|encerrada`; o motor financeiro também procura `inadimplente` e `aguardando_pagamento`, valores que
  não existem no enum, então na prática só `ativa` conta.) Ficam de fora: matrícula pendente, suspensa, cancelada ou encerrada; aluno
  `inativo`, `suspenso` ou `cancelado`. Cobrança sem `invoice_url` não é enviada: gera linhas `falhou` com erro "sem link", que aparecem
  em `/avisos`. Cobrança manual (`origin`) entra se tiver link.
- **Janela de envio:** 08:00–20:00 em Brasília (via `src/lib/brt.ts`). Fora dela, o aviso espera a próxima abertura.
- **Link:** `charges.invoice_url`. Cobrança sem link não é enviada: fica `falhou` com erro "sem link" e aparece na tela de avisos.
- **Reavaliação:** imediatamente antes de enviar, relê a cobrança. Paga/cancelada → `cancelada`.
- **Expiração:** cada aviso expira ao fim do dia do evento + 24 h (atraso: 24 h). Avisos expirados nunca são enviados — é isso que impede
  o "dilúvio" ao ligar um provedor.
- **Repetição de falha:** erro transitório (rede, 5xx) → até 3 tentativas (5 min, 30 min, 3 h). Erro permanente (número inválido) → `falhou`.
- **Os dois canais sempre saem:** WhatsApp e e-mail em paralelo, cada um com sua linha; falha de um não afeta o outro.

### Destinatário

- Aluno maior: `students.phone` / `students.email`.
- Aluno menor (`is_minor`): **todos** os responsáveis em `guardians` (via `guardian_students`) que tenham contato; se nenhum tiver, o próprio aluno.
- A chave de idempotência inclui o destinatário. Um responsável com vários filhos recebe **uma mensagem por cobrança** (sem consolidação na v1).
- Telefone normalizado para o padrão internacional (reaproveita a regra de `whatsappLink`).

### Provedores de envio

Interface única `CanalEnvio.enviar(mensagem) → { ok, idExterno?, erro?, permanente? }`. Escolha por variável de ambiente no servidor:

- `WHATSAPP_PROVIDER=desligado | evolution | meta` (padrão `desligado`).
  - `evolution`: HTTP para um servidor Evolution API (`EVOLUTION_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`). Texto livre.
    Risco conhecido: número pode ser bloqueado pelo WhatsApp por ser API não oficial; por isso o e-mail sempre sai também.
  - `meta`: WhatsApp Cloud API (`META_PHONE_NUMBER_ID`, `META_TOKEN`). Mensagem iniciada pela empresa exige **modelo aprovado**
    pela Meta; cada `template_key` mapeia para o nome do modelo aprovado (`META_TEMPLATE_<chave>`). Sem mapeamento, o aviso
    falha com erro claro. Os parâmetros do modelo são posicionais: a ordem fica numa constante no código por `template_key`
    (lembrete e vencimento: nome, aluno, plano, vencimento, link; atraso: nome, aluno, dias, link; professor: aluno, turma — `aluno` existe porque, para menor, `nome` é o do responsável). `aviso_professor_atraso` também
    precisa de modelo aprovado; enquanto não houver, esse aviso sai só no `painel`.
- `EMAIL_PROVIDER=desligado | resend` (padrão `desligado`). Resend via HTTP (`RESEND_API_KEY`, `EMAIL_FROM`), sem dependência nova.
- Provedor `desligado`: os avisos ficam `pendente` até expirar (ver "Expiração"); nada é enviado e nada quebra. A tela de avisos
  mostra "WhatsApp desligado / e-mail desligado" no topo.

### Terminal e professores

- `registrarPresencaFacial` ganha um status novo, **`PRESENCA_COM_PENDENCIA`**: a presença é registrada exatamente como hoje e o
  motor financeiro indica atraso (`status_summary === "late"`). Hoje o aluno em atraso retorna `PRESENCA_REGISTRADA`.
- `terminal-estado.ts` mostra, para esse status: título "Presença registrada, <nome>" e detalhe **"Procure um professor"**.
  Sem valor, sem a palavra pagamento/atraso.
- O `facial-vps` repassa o status sem filtro, então **não muda**. O contrato do portal para o serviço (`{status, primeiroNome, turma}`)
  só ganha um valor de status; verificar na implementação que o serviço não valida a lista de status.
- Aviso aos professores: ao devolver `PRESENCA_COM_PENDENCIA`, enfileira `aviso_professor_atraso` para o professor da turma da
  presença (`classes.teacher_id`: o schema tem um professor por turma) — WhatsApp, se `teachers.phone`, e `painel`. Turma sem professor,
  ou professor sem usuário: o aviso de `painel` vai para a administração. **No máximo um por aluno por dia** (chave de idempotência
  `prof_atraso:<aluno>:<data BRT>`). Texto: "<Aluno> chegou na turma <turma> com pendência financeira. Oriente-o a falar com a
  recepção." Sem valores.
- `painel`: o professor vê um cartão com os avisos do dia em `/painel` (a rota já existe e é compartilhada), com botão "ok" que
  marca `lida`. RLS: o professor lê e atualiza (`lida`) só os avisos `painel` dele (via `current_teacher_id()`); a administração
  lê tudo.

### Tela da administração

`/avisos` (somente admin): lista paginada de avisos com status/erro, filtros por status e aluno, botão **reenviar** (cria uma nova
tentativa manual) e o estado dos provedores. O botão `wa.me` manual da cobrança continua existindo e funcionando.

### Modelos de mensagem

Reaproveita `whatsapp_templates`. A migration passa a ter modelos para `lembrete_vespera`, `vencimento`, `atraso`,
`aviso_professor_atraso` (os atuais `cobranca_preventiva` etc. são mantidos). Variáveis já existentes: `nome`, `plano`,
`data_vencimento`, `dias_atraso`, `link_regularizacao`; novas: `turma`, `aluno`. O e-mail usa o mesmo texto, com assunto por tipo.
As mensagens de cobrança sempre incluem `{{link_regularizacao}}`.

## Restrições

- **Lovable:** o schema muda por migration aplicada pelo Luis (Lovable/Supabase). `types.ts` é editado à mão até lá, como na biometria.
- **Servidor:** Node 22 próprio em `~/portal/node`; sem npm no `nexus` (nada de dependência nova que precise de instalação lá).
- **Datas** sempre por `src/lib/brt.ts` (o servidor não está em Brasília).
- **Segredos** só em `~/portal/.env` no servidor; nada em chat nem git. O deploy não sobrescreve o `.env`.
- **Portão:** `bunx tsc --noEmit` limpo, `bun run test` verde, `NITRO_PRESET=node-server bun run build`.

## Critérios de aceite

1. Cobrança `pendente` que vence amanhã gera exatamente 1 lembrete por canal por destinatário, **mesmo com o job rodando 10 vezes**.
2. Cobrança paga ou cancelada antes do envio vira `cancelada` e nada é enviado.
3. `PAYMENT_OVERDUE` enfileira o aviso de atraso na hora; fora de 08:00–20:00 BRT, ele só sai na abertura seguinte.
4. Com provedores `desligado`: nenhum envio, nenhuma exceção; avisos velhos expiram e **não** são enviados quando o provedor é ligado.
5. Aluno em atraso na biometria: presença gravada, status `PRESENCA_COM_PENDENCIA`, tela "Procure um professor" sem motivo, 1 aviso por dia
   aos professores da turma, sem valores.
6. Aluno menor: o aviso vai ao responsável; sem responsável com contato, vai ao aluno; sem nenhum contato, `sem_destino`.
7. Adaptadores `evolution`, `meta` e `resend` passam em testes contra um servidor HTTP falso; nenhum teste chama serviço real.
8. Erro transitório tenta de novo (5 min, 30 min, 3 h); erro permanente marca `falhou`; ambos aparecem em `/avisos`.
9. A rota interna recusa chamadas sem o segredo, com segredo errado, ou que tragam `X-Forwarded-For`/`Forwarded`.
10. Matrícula que não seja `ativa`, aluno que não seja `ativo`/`inadimplente` e cobrança sem link não geram aviso de cobrança (a sem link gera linha `falhou`).
11. Webhook `PAYMENT_OVERDUE` duplicado, webhook perdido e varredura simultânea resultam em **um** aviso de atraso por destinatário e canal.

## O que fica para o construtor decidir

Nomes de colunas e índices, formato exato do assunto do e-mail, visual da tela `/avisos` e do cartão do painel do professor,
estrutura de pastas, texto final de cada modelo (partindo dos que já existem).

## Decisões minhas (Luis pode trocar)

- **Régua:** 1 dia antes + no dia + atraso na hora + lembretes nos dias 3 e 7. (O modelo atual dizia "3 dias antes"; o Luis pediu 1 dia.)
- **Janela 08:00–20:00**: "no mesmo instante" vale dentro da janela; fora dela espera a abertura.
- **Cron:** timer no `nexus` chamando o portal (em vez de pg_cron ou Cloudflare), porque o portal e o `nexus` já são o ambiente em uso.
- **E-mail:** Resend (único provedor de e-mail previsto). Exige domínio com SPF/DKIM (registro.br, feito pelo Luis).
- **Sem link, sem cobrança.**
- **Aviso aos professores** por WhatsApp + painel.
- **Menor de idade** → todos os responsáveis com contato.
- **Atraso** disparado pela varredura (`due_date`), com o webhook só acelerando; elegibilidade e rota interna como descritos acima.

## Dependências do Luis (para ligar de verdade)

1. Aplicar a migration (Lovable/Supabase).
2. Escolher e configurar o provedor de WhatsApp quando tiver o número (Evolution no `nexus`, ou Meta com modelos aprovados).
3. Criar conta Resend e verificar o domínio de envio de e-mail (DNS no registro.br).
4. Preencher as variáveis no `~/portal/.env`.
