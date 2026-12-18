# HANDOVER — Checkmat Hub / Progressive BJJ

## Objetivo

Sistema interno de uma única academia (Progressive / Checkmat): matrículas, alunos, planos, financeiro
(Asaas), presença. Em andamento: **portal hospedado no servidor `nexus`** e **biometria facial nova** (ArcFace,
rodando no `nexus`) no lugar do `face-api.js`. Desenho: `docs/superpowers/specs/2026-11-02-reconhecimento-facial-vps-design.md`.
Plano: `docs/superpowers/plans/2026-11-02-reconhecimento-facial-vps.md` (o contrato entre portal e serviço está nele).

## Estado (2026-11-02)

**Servidor `nexus`** (Debian 13, 4 CPU, 7,6 GB; é uma máquina na rede local do Luis, não um datacenter):
- Portal: `~/portal`, serviço `portal-flowfight` (127.0.0.1:3100), **público** em `https://nexus.tail22dee4.ts.net:8443`
  (Funnel). **A versão no ar é a ANTERIOR à biometria nova** (ainda com `face-api.js`): foi proposital não publicar.
- Reconhecimento: `~/facial-vps`, serviço `facial-vps` (127.0.0.1:8100, só local), repositório local
  `C:\Users\darkp\Documents\totem\facial-vps` (6 commits, **sem remoto**: `gh` está com token inválido). Verificado no
  servidor: `verificar` ok, modelo carrega, auth recusa sem credencial, ~0,38 s por quadro com 1 rosto (CPU).
- Segredos entre portal e serviço (`FACIAL_*` / `SEGREDO_*`) já gerados e iguais nos dois `.env`.
- Caddy 2.6.2 **instalado e PARADO**, `deploy/Caddyfile` validado (`app.progressivebjj.com.br`: `/` → portal, `/facial/*` → serviço).

**Código do portal (local, não publicado, não é git):** biometria nova implementada — cadastro com 3 fotos pela VPS,
exclusão real, rota `/api/public/facial-match` (regra única de presença em `facial-attendance.server.ts`), terminal novo
(`/terminal`), token de terminal, termo v2, página de auditoria reescrita, `face-api.js` e as server functions sem login
removidos. Portão: `bunx tsc --noEmit` limpo, `bun run test` **103 passam**, `bun run build` ok.

## Para o Luis (bloqueia publicar a biometria)

1. **Aplicar a migration** `supabase/migrations/20261102120000_biometria_vps.sql` no Supabase (via Lovable). Sem ela o
   cadastro de rosto falha (colunas `rostos`/`engine`). Ela zera os vetores antigos e inativa os perfis antigos.
2. Preencher em `~/portal/.env` (estão vazios): `SUPABASE_SERVICE_ROLE_KEY`, `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN`.
   Sem a primeira, `/api/public/facial-match` não consegue registrar presença.
3. Supabase → Auth → URL Configuration: permitir `https://nexus.tail22dee4.ts.net:8443` (e o domínio novo).
4. Depois disso: `bash scripts/deploy-vps.sh` e `ssh luis@192.168.0.25 'systemctl --user restart portal-flowfight'`.
5. **Domínio** `app.progressivebjj.com.br` (registro.br; DNS é o do próprio registro.br, DNSSEC ligado; raiz e `www` ainda
   apontam ao Lovable, site "ROLL X": não mexer até o Luis decidir): criar registro A `app` → IP público (hoje `189.6.20.173`,
   residencial, pode mudar), IP fixo para o `nexus` no roteador + redirecionar 80/443; então `sudo systemctl enable --now caddy`.
6. Revisar o termo `src/lib/biometric-term.ts` (não passou por advogado). Não há exclusão automática ao encerrar matrícula.

## Avisos e cobrança (etapa 1 de 5): implementado, NÃO publicado

Pedido do Luis em 2026-11-02, em 5 etapas: (1) avisos/cobrança, (2) autocadastro pago na saída da aula, (3) frequência/evolução de
faixa/ausência >1 semana/check-in por geolocalização, (4) produto e graduação em massa, (5) recado temporário em modal. Desenho e
plano da etapa 1: `docs/superpowers/specs/2026-11-02-avisos-e-cobranca-design.md` e `docs/superpowers/plans/2026-11-02-avisos-e-cobranca.md`.

**Feito** (portão: `bunx tsc --noEmit` limpo, `bun run test` verde, `NITRO_PRESET=node-server bun run build` ok):
régua (1 dia antes, no dia, atraso na hora e nos dias 3 e 7) por WhatsApp e e-mail com o link do Asaas; provedores Evolution API,
Meta Cloud API e Resend, **todos desligados por padrão**; status `PRESENCA_COM_PENDENCIA` no terminal ("Procure um professor") com
aviso ao professor da turma (painel + WhatsApp, 1 por aluno por dia, sem valores); tela `/avisos` (administração) e cartão no `/painel`.
As notificações nativas do Asaas continuam ligadas (decisão do Luis); os avisos do portal são um segundo canal.

**Preparado no nexus:** `AVISOS_CRON_SECRET` gerado em `~/portal/.env`; unidades `avisos.service`/`avisos.timer` instaladas em
`~/.config/systemd/user/` (verificadas, **timer NÃO habilitado**); `/etc/caddy/Caddyfile` atualizado (Caddy segue parado).

**Para o Luis ligar de verdade:**
1. Aplicar a migration `supabase/migrations/20261103120000_avisos_cobranca.sql` (Lovable/Supabase), junto com a da biometria.
2. Depois de publicar o portal (`bash scripts/deploy-vps.sh`): `systemctl --user enable --now avisos.timer` no nexus.
3. WhatsApp: com o número em mãos, `WHATSAPP_PROVIDER=evolution` (+ `EVOLUTION_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`) ou
   `meta` (+ `META_PHONE_NUMBER_ID`, `META_TOKEN`, um `META_TEMPLATE_<CHAVE>` por modelo aprovado). Parâmetros de cada modelo da Meta:
   `PARAMETROS_META` em `canais/meta.server.ts`. O `sendText` do Evolution é o da v2: conferir na versão instalada.
4. E-mail: conta Resend, domínio verificado (SPF/DKIM no registro.br), `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`.
5. Reiniciar `portal-flowfight` depois de editar o `.env`. Conferir em `/avisos` o estado dos provedores.

**Não verificado:** nenhum envio real (nem WhatsApp nem e-mail); as telas `/avisos` e o cartão do professor só passaram por tipos e
build, sem dados reais; o `sendText` do Evolution e o formato dos modelos da Meta seguem a documentação, não um servidor de verdade.
Provado de verdade: rota interna na build de produção (401/401/403/500 sem vazar detalhe), segredo por stdin sem aparecer no `ps`,
Caddy bloqueando `/api/internal/*` numa instância temporária.

**Revisão independente (feita) e o que mudou por causa dela:** o envio só lista canais com provedor ligado (um canal desligado não
trava o outro); "Reenviar" não manda mensagem sem link, nem sem destino, nem lembrete velho ("vence amanhã" depois da data);
falha na geração não para o envio (e vice-versa); a varredura filtra e pagina no banco; resposta 2xx de provedor **sem id
reconhecível vira `falhou` (não é repetida)**, porque o provedor pode ter aceitado a mensagem; o Resend recebe chave de
idempotência. Tudo com teste que falhava antes. Suíte: 318 testes.

**Antes de ligar um provedor (recomendações da revisão):**
1. Habilite o timer **primeiro com os provedores desligados** e olhe `/avisos` por um dia. Na primeira execução com provedor ligado
   sai um aviso de atraso para toda cobrança vencida hoje, inclusive muito antiga.
2. Faça um **envio de teste para você mesmo** (WhatsApp e e-mail) e confira o formato de resposta de cada provedor: se a versão
   instalada do Evolution devolver o id em outro campo, as mensagens aparecem como `falhou` (sem repetir) até ajustarmos `evolution.server.ts`.
3. Ligue o e-mail antes do WhatsApp; o WhatsApp só depois de o envio de teste passar.

**Adiado (Minor, ver ledger):** erros de gravação do resultado ignorados; Meta sem modelo do professor gera `falhou` de ruído; cor
amarela do terminal para quem tem pendência; sem alerta ativo de falhas; `avisos.service` carrega o `.env` inteiro; `curl -m 120`
menor que o pior caso; `sem_destino` sem botão de reenvio.

## Etapas 2 a 5: implementadas, NÃO publicadas

Desenho, decisões e contratos: `docs/superpowers/plans/2026-11-02-etapas-2-a-5.md`. **Uma migration só** para as quatro etapas:
`supabase/migrations/20261104120000_etapas_2_a_5.sql` (aplicar **depois** da `20261103120000_avisos_cobranca.sql`; ambas pelo Lovable/Supabase).

| Etapa | O que ficou pronto no código |
|---|---|
| 2. Autocadastro pago | A espera do PIX agora consulta o servidor a cada 4 s (antes lia `charges` como anônimo e a RLS bloqueava: o aluno nunca via "pago"); tela "Matrícula confirmada" com como entrar e o próximo passo (biometria); boas-vindas por WhatsApp e e-mail na primeira cobrança paga; cartaz com QR em `/cartaz-matricula` (menu da administração). |
| 3. Frequência | Evolução até a próxima faixa e presenças no ano (aluno, responsável e ficha); check-in por geolocalização (mesma regra de turma/horário/limite da biometria); aviso de ausência (>7 e até 60 dias); `/regras-graduacao` e geolocalização em `/configuracoes`. |
| 4. Em massa | `/produtos` (catálogo + cobrar vários alunos de uma vez, PIX no Asaas, aviso com link) e `/graduacao` (graduar vários alunos de uma vez; antes era link morto no menu). |
| 5. Recados | `/recados` (período, alvo todos ou alunos escolhidos, uma vez ou a cada acesso) e modal ao entrar no sistema. |

**Decisões minhas (o Luis pode trocar):** teto de **60 dias** para o aviso de ausência (passado disso a pessoa provavelmente saiu; a primeira varredura
mandaria "já faz 300 dias" a todo ex-aluno com matrícula ainda ativa); índice único em `charges (product_id, student_id)` (produto cobrado uma vez por aluno;
cobrança cancelada libera); cobrança de produto entra na régua e na inadimplência; cartaz do QR é uma rota aberta (só tem o endereço público);
`qrcode` é a única dependência nova; modal de recado só fecha pelo botão (Esc/clique fora não contam como leitura);
graus de 0 a 4 na graduação em massa (a ficha individual aceita 0 a 6); `graduations` grava `awarded_by` (a tabela não tem `teacher_id`).

**Revisão independente das etapas 2 a 5 (feita) e o que mudou por causa dela:** a cobrança de produto não recebe mais os lembretes de véspera e de
vencimento (falam em "mensalidade"/"plano" e repetiriam o aviso da criação; só o atraso, agora com texto neutro, vale para ela); a cobrança em massa reserva a linha em `charges`
ANTES de criar no Asaas (com `externalReference`) e cancela o pagamento do Asaas se a gravação falhar, para não sobrar pagamento sem registro; leituras com muitos ids são
divididas em lotes de 100; a ausência **não avisa ninguém se ninguém treinou na semana** (recesso, feriado, biometria fora do ar) e cria no máximo **10 avisos novos por
execução** (até 40 por dia) para o lançamento não virar enxurrada; a barra de evolução conta desde o dia em que o aluno recebeu a **faixa atual** (não zera a cada grau);
professor não lê mais produtos/preços (RLS); a boas-vindas é enfileirada logo depois de marcar o pagamento (não se perde se um passo seguinte falhar).
**Atenção (decisão registrada, mas você precisa saber):** como a cobrança de produto fica ligada à matrícula, **uma cobrança de produto vencida torna o aluno `inadimplente`**
(vira "Procure um professor" na biometria e aviso ao professor). Se não for isso que você quer, a mudança é no motor financeiro.
Ao abrir o cartaz de matrícula, **abra pelo endereço público** (o QR usa o endereço da página em que você está).

**Valores provisórios para você ajustar:** `graduation_rules` (aulas e meses por faixa) vem com números **de exemplo**; acerte em `/regras-graduacao`.
Geolocalização: informe latitude/longitude/raio da academia em `/configuracoes` (sem isso o check-in fica desligado).

**Para ligar:** além dos passos da etapa 1, defina `PUBLIC_SITE_URL` no `~/portal/.env` (entra no texto de boas-vindas).

**Roteiro de teste (quando houver telefone e e-mail seus):**
1. Aplicar as duas migrations, `bash scripts/deploy-vps.sh`, reiniciar o portal, habilitar o timer **com os provedores desligados** e olhar `/avisos`.
2. Ligar o e-mail (Resend) e depois o WhatsApp. Para cada um, use o cartão **"Enviar um teste"** em `/avisos` (administração): digite o SEU telefone ou e-mail e ele
   manda uma mensagem fixa, sem aluno nem cobrança, e mostra na tela se o provedor aceitou ou o motivo da recusa. Só depois mande um aviso real (ex.: cobrança de um
   produto de R$ 5 só para o seu aluno de teste). (Provedor Meta exige modelo aprovado, então o teste direto não vale para ele: use um aviso real.)
3. Matrícula de ponta a ponta com um aluno de teste (idealmente Asaas em sandbox): PIX → a tela confirma sozinha → chegam as boas-vindas.
4. Recado só para o seu aluno de teste: entrar com o login dele e ver o modal.
5. Graduação em massa com dois alunos de teste; conferir a ficha de cada um.
6. Geolocalização: cadastrar a posição da academia, fazer check-in no celular dentro e fora do raio, dentro e fora do horário de uma turma.
7. Ausência: só dispara entre 08:00 e 09:00; para ver sem esperar, use um aluno de teste cuja última presença seja de 8 a 60 dias atrás.

**Não verificado de verdade (nenhuma destas etapas):** Asaas real, WhatsApp/e-mail reais, GPS real, banco real e RLS reais, telas no navegador (só `tsc`, build e testes com banco falso).
Pontos a olhar na primeira execução com banco: embeds `students!inner(...)` com filtro em relação, `.or("return_date.is.null,...")` das suspensões,
embed `recado_alunos(count)`, `upsert` com `onConflict`.

**Fora do escopo, mas visto:** a `GraduationForm` da ficha individual atualiza `students` com o cliente do usuário, e a RLS de `students` só libera escrita
para a administração, então professor provavelmente não consegue graduar por ali.

## Hospedagem pelo Lovable + VPS (2026-11-07)

O dono vai receber o projeto e pretende hospedar o site no Lovable (alvo Cloudflare) e talvez alugar uma VPS. Visão completa, 
com as duas opções para a biometria (reconhecimento no navegador x `facial-vps` numa VPS) e as pendências: **`estadoatual.md`**.
Feito: `facial-vps` ganhou CORS configurável (`ORIGENS_PERMITIDAS`, commit `fe644a0`, 107 testes) e a seção 10 de 
`deploy/INSTALAR.md`. Portão conferido: `tsc` limpo, 771 testes no portal (o número antigo de 318 estava defasado).
Não verificado: site no Cloudflare chamando a VPS e vice-versa; variáveis de servidor via `process.env` no Lovable; agendador dos avisos fora do nexus.

## Decisões

- Reconhecimento no servidor; PC da recepção só captura e exibe. Ninguém migra: todos recadastram.
- Mantido o Supabase (login + RLS + 39 migrations são o app). Rostos ficam fora dele, no `facial-vps`; o Supabase guarda
  só vínculo, consentimento, auditoria e presença.
- O serviço não guarda nomes (só UUID); o nome vem do portal. O estado "vendo" não revela quem é.
- O terminal envia o quadro em resolução cheia (≤1280 px): `LARGURA_MIN_ROSTO` (110) é em pixels da imagem recebida.
- Mensagens de bloqueio no terminal não dizem o motivo (nada de inadimplência na frente da turma).
- Sem Docker: systemd de usuário + Node 22 próprio para o portal + `uv` para o serviço.
- Repositório novo e privado `facial-vps` (decisão do Luis) em vez de branch do totem; o totem original não foi alterado.

## Como retomar

- Portal: `bun install`, `bun run dev` (8080); testes `bun run test`; deploy `bash scripts/deploy-vps.sh`.
- Serviço: `cd C:\Users\darkp\Documents\totem\facial-vps && uv sync && uv run pytest` (96 passam). Atualizar no servidor:
  enviar com `git archive HEAD | ssh luis@192.168.0.25 'tar -x -C ~/facial-vps'`, `uv sync`, `systemctl --user restart facial-vps`.
- Logs: `ssh luis@192.168.0.25 'journalctl --user -u portal-flowfight -f'` e `... -u facial-vps -f`.
- Fase 5 (operacional): recadastrar o grupo piloto, rodar uma semana, olhar `desconhecido`/`facial_attempts_logs` e calibrar
  `LIMIAR_SIMILARIDADE`, `MARGEM_MINIMA`, `LARGURA_MIN_ROSTO` no `.env` do serviço. **Backup** de `~/facial-vps/dados/`.

## Não verificado

- Nada foi testado com câmera real nem com aluno real (cadastro → terminal → presença): falta migration + chave de serviço.
- A chamada real do serviço ao portal só foi testada com simulação; o contrato do token foi validado TS↔Python.
- Limiares não calibrados. Latência de rede da recepção até o servidor não medida.
- `bun run lint` do portal tem milhares de erros pré-existentes (formatação); nos arquivos novos só restam `any` herdados do padrão do projeto.
