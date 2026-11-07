# Estado atual — Checkmat Hub / Progressive BJJ

Documento de passagem do projeto. Baseado no `HANDOVER.md` (atualizado em 02/11/2026) e na revisão de 07/11/2026.
Detalhes técnicos: `CLAUDE.md`. Desenhos e planos: pasta `docs/`.

---

## 1. O que é o projeto

Sistema interno de uma única academia (Progressive / Checkmat): matrículas, alunos, planos, financeiro (Asaas),
presença por reconhecimento facial e por geolocalização, avisos de cobrança, graduação de faixas e recados.

Tecnologia: TanStack Start (React 19, SSR) + Supabase.

## 2. O que é o Supabase (para quem não conhece)

O Supabase é o **banco de dados e o sistema de login** do projeto. Ele guarda:

- alunos, responsáveis, matrículas, planos, turmas, presenças, cobranças, avisos;
- os usuários que entram no sistema (administração, professor, aluno) e o que cada um pode ver ou alterar
  (regras de acesso chamadas **RLS**; a autorização real do sistema está no banco, não só nas telas).

O Lovable cria e conecta um projeto Supabase automaticamente. Sem ele o sistema não tem dados nem login.
As **migrations** (pasta `supabase/migrations/`) são os scripts que montam e alteram as tabelas do banco.
Elas **só se aplicam pelo Lovable/Supabase**, não pelo código.

## 3. O que está pronto no código (nada publicado ainda)

Tudo foi implementado, mas **não foi publicado nem testado com dados reais**.

| Área | O que existe |
|---|---|
| Biometria facial nova | Cadastro com 3 fotos, exclusão real, terminal `/terminal`, rota `/api/public/facial-match`, termo de consentimento v2, página de auditoria. Substitui o `face-api.js` antigo. |
| Avisos e cobrança | Régua (1 dia antes, no dia, atraso na hora e nos dias 3 e 7) por WhatsApp e e-mail com link do Asaas; aviso ao professor quando o aluno entra com pendência; tela `/avisos`. Provedores desligados por padrão. |
| Autocadastro pago | Matrícula pelo QR (`/matricula`, cartaz em `/cartaz-matricula`), espera do PIX, tela de confirmação, boas-vindas. |
| Frequência | Evolução até a próxima faixa, presenças no ano, check-in por geolocalização, aviso de ausência, `/regras-graduacao`. |
| Em massa | `/produtos` (cobrar vários alunos) e `/graduacao` (graduar vários alunos). |
| Recados | `/recados` com modal ao entrar no sistema. |

Verificações feitas: `bunx tsc --noEmit` limpo, `bun run test` verde (771 testes no portal; 107 no serviço facial, conferidos em 07/11) e
`bun run build` ok. Revisão independente feita nas etapas de avisos e nas etapas 2 a 5.

## 4. Pendências

### 4.1 Para publicar (bloqueia tudo)

1. **Aplicar 3 migrations no Supabase (pelo Lovable), nesta ordem:**
   1. `20261102120000_biometria_vps.sql` (**zera os vetores faciais antigos** e inativa os perfis antigos; todos recadastram)
   2. `20261103120000_avisos_cobranca.sql`
   3. `20261104120000_etapas_2_a_5.sql`
2. **Configurar segredos no servidor** (nunca no git, nunca no chat): `SUPABASE_SERVICE_ROLE_KEY`, `ASAAS_API_KEY`,
   `ASAAS_WEBHOOK_TOKEN`, `PUBLIC_SITE_URL`, `AVISOS_CRON_SECRET`, `FACIAL_SHARED_SECRET`.
   Os nomes de todas as variáveis de aviso estão em `deploy/env.avisos.exemplo`.
3. **Supabase → Auth → URL Configuration:** liberar o endereço público do site.
4. **Publicar** e testar o fluxo real (ver seção 6).

### 4.2 Decisão importante: como deixar a biometria facial utilizável

**O problema.** O código foi preparado para rodar tudo num servidor próprio (`nexus`, PC local do Luis), com deploy por
`scripts/deploy-vps.sh`. O Lovable publica **só o site** (build para Cloudflare, `bun run build`) e o banco (Supabase).
O reconhecimento facial roda num **serviço separado, o `facial-vps`** (Python 3.12 + InsightFace/ArcFace `buffalo_l` +
onnxruntime + FastAPI, banco SQLite e fotos em disco). Repositório à parte em
`C:\Users\darkp\Documents\totem\facial-vps` (**sem remoto git**; enviar junto com o projeto).
Por isso há dois caminhos para a biometria funcionar com o site no Lovable:

#### Opção A — "Tudo no Lovable" (sem servidor próprio): reconhecimento no navegador da recepção

**Não existe pronta; é desenvolvimento novo.** O serviço atual não roda no Lovable: o Cloudflare Workers (site) e as
Edge Functions do Supabase não executam Python/InsightFace nem carregam o modelo (avaliação minha, não testada).
O que dá para fazer é trazer o reconhecimento para dentro do `/terminal`, no navegador do PC da recepção (volta ao desenho
antigo com `face-api.js`, ou usa os modelos ArcFace via ONNX Runtime Web no navegador; ambos precisam ser provados).

- **Prós:** sem servidor para manter; sem custo mensal extra; tudo publica pelo Lovable; sem domínio/HTTPS extra.
- **Contras:**
  - reescrever terminal, cadastro de rosto e as três travas contra falso positivo (limiar, margem sobre o 2º colocado,
    voto de 5 quadros) em TypeScript; refazer testes;
  - **os vetores faciais de todos os alunos descem para o navegador** (era exatamente o achado de segurança do desenho
    original, seção 6 de `docs/superpowers/specs/2026-11-02-reconhecimento-facial-vps-design.md`); exigiria login de staff,
    RLS rígida e termo de consentimento revisado;
  - precisão e velocidade dependem do PC da recepção (o desenho original escolheu o servidor por "melhor desempenho");
  - a coluna `descriptor` foi zerada/abandonada pela migration `20261102120000`; seria preciso voltar a usá-la;
  - esforço estimado: de dias, não de horas; qualidade menor que a do ArcFace no servidor.
- **Quando faz sentido:** se o dono não quiser pagar nem manter servidor algum e aceitar a precisão menor.

#### Opção B — Site no Lovable + `facial-vps` numa VPS alugada (recomendada)

O portal já está pronto para isso; a VPS só roda o serviço facial.

**O que a VPS precisa:**
- Linux (Debian/Ubuntu), sem Docker; `uv` (instala o Python 3.12), `git` e `libgomp1`. Passo a passo em
  `facial-vps/deploy/INSTALAR.md` e unidade systemd em `facial-vps/deploy/facial-vps.service`.
- **Tamanho:** a única medição foi no `nexus` (4 CPU, 7,6 GB): ~0,38 s por quadro com 1 rosto, só CPU. Menos que isso
  não foi testado; começar com **no mínimo 2 vCPU e 4 GB** e medir antes de contratar por mais tempo.
- **Um subdomínio com HTTPS** (ex.: `facial.progressivebjj.com.br`, registro A no registro.br apontando para o IP da VPS).
  Sem HTTPS o navegador bloqueia o envio dos quadros. Caddy resolve o certificado sozinho (há modelo em `deploy/Caddyfile`
  do portal). Firewall: só portas 80 e 443; o serviço escuta apenas em `127.0.0.1:8100`.
- Backup periódico de `~/facial-vps/dados/` (`banco.sqlite3` e `faces/`). Sem isso, perder a VPS = recadastrar todo mundo.

**Código: PRONTO (feito em 07/11).** O terminal chamava `/facial` na mesma origem (o Caddy do `nexus` servia site e serviço
no mesmo domínio) e o serviço não tinha CORS; com o site no Lovable e a VPS em outro domínio o navegador bloquearia.
Agora o serviço lê `ORIGENS_PERMITIDAS` (origens separadas por vírgula; `*` é recusado e o serviço não sobe; vazio = sem
CORS, como antes). O CORS libera só `POST`/`GET`, só `Authorization` e `Content-Type`, sem cookies; o segredo do site
(`X-Facial-Secret`) e o `DELETE` **não** são liberados. Commit `fe644a0` no repositório `facial-vps`; suíte do serviço:
107 testes passando (inclui preflight liberado, origem desconhecida recusada, `DELETE` recusado e sem origens = sem CORS).
Passo a passo completo na **seção 10 de `facial-vps/deploy/INSTALAR.md`**.

**Configuração (nada de código; o dono ou quem implanta faz):**
1. **Na VPS** (`~/facial-vps/.env`): `SEGREDO_SITE`, `SEGREDO_TERMINAL`, `ORIGENS_PERMITIDAS=https://<site-publico>` e
   `URL_SITE_MATCH=https://<site-publico>/api/public/facial-match`. Caddy com `facial.<dominio>` → `127.0.0.1:8100`.
2. **No Lovable/Cloudflare, variável de BUILD:** `VITE_FACIAL_API_BASE=https://facial.<dominio>` (lida em
   `src/components/biometrics/useReconhecimentoVps.ts`).
3. **No Lovable/Cloudflare, variáveis de SERVIDOR:** `FACIAL_API_URL` (mesma URL), `FACIAL_SHARED_SECRET` (= `SEGREDO_SITE`)
   e `FACIAL_TERMINAL_SECRET` (= `SEGREDO_TERMINAL`).
4. Rodar o teste de preflight do passo 5 da seção 10 do `INSTALAR.md` com `curl`.

**Ainda NÃO verificado nesse arranjo** (só dá para provar com a VPS e o site publicados):
- o site no Cloudflare chamando a VPS (cadastro de rosto e exclusão) e a VPS chamando de volta o `/api/public/facial-match`;
- se o ambiente do Lovable expõe as variáveis de servidor via `process.env` (o código lê assim, ex. `FACIAL_API_URL`,
  `ASAAS_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`); confirmar na primeira publicação, pois a tela de teste (`/avisos`,
  `/terminal`) acusa o que faltar;
- o `bun run build` padrão (alvo Cloudflare) foi rodado antes e passou, mas o site nunca foi publicado por esse alvo com
  as rotas `/api/public/*` e `/api/internal/*` usadas pela biometria e pelos avisos.

- **Prós:** mantém o ArcFace e as travas já implementadas e testadas (107 testes no serviço); vetores ficam só na VPS
  (vazar a VPS não dá acesso ao banco: ela não tem chave do Supabase); desempenho melhor; se a VPS cair, o site continua
  e o lançamento manual de presença serve de reserva.
- **Contras:** custo mensal da VPS (não pesquisei preços), manutenção (atualizações, backup, monitoramento) e um
  subdomínio a mais.

**Ponte enquanto a VPS não existe:** o `facial-vps` pode continuar no `nexus` (exposto pelo Funnel do Tailscale) só para o
grupo piloto, com o mesmo CORS e as mesmas variáveis acima (apontando para o endereço do Funnel). **Não deve virar produção do dono**: é um PC pessoal na rede
local do Luis, sem garantia de energia/internet.

#### Comparação rápida

| | A. Navegador (Lovable puro) | B. VPS alugada |
|---|---|---|
| Esforço de desenvolvimento | Alto (reescrever reconhecimento) | Código pronto; falta só configurar |
| Custo mensal extra | Nenhum | VPS |
| Precisão/velocidade | Menor, depende do PC | Maior (ArcFace no servidor) |
| Segurança dos vetores | Pior (vão para o navegador) | Melhor (ficam na VPS) |
| Manutenção | Nenhuma | Backup e atualização da VPS |
| Código existente aproveitado | Pouco | Quase todo |

**Recomendação:** Opção B. A A só vale se o dono recusar qualquer servidor; nesse caso, abrir um novo desenho e spec
antes de implementar.

#### Independente da opção: avisos automáticos precisam de um agendador

Hoje é um timer systemd no `nexus` (a cada 15 min) chamando `POST /api/internal/avisos/processar` com o segredo
`AVISOS_CRON_SECRET`. No Lovable é preciso outro agendador: um cron externo qualquer (ou a própria VPS, com um timer
chamando a URL pública) que faça essa chamada. Sem isso, cobrança e ausência não são avisadas.
Segredos de servidor (Asaas, service role, `AVISOS_CRON_SECRET`) vão no ambiente do Lovable/Cloudflare, nunca em arquivo.
O endereço `/api/internal/*` era bloqueado pelo Caddy do `nexus`; na hospedagem do Lovable essa proteção some, então o
segredo `AVISOS_CRON_SECRET` passa a ser a única barreira (a rota já recusa chamadas com `X-Forwarded-For`/`Forwarded`,
o que **pode bloquear** um agendador que passe por proxy: testar).

### 4.3 Domínio

`app.progressivebjj.com.br` (DNS no registro.br). Raiz e `www` ainda apontam ao Lovable (site "ROLL X"): **não mexer**
até o dono decidir. Se o site ficar no Lovable, o domínio é configurado por lá e o Caddy/IP fixo do plano antigo deixam de
ser necessários para o site. Na **Opção B** (4.2) ainda é preciso um subdomínio para a VPS facial.

### 4.4 Provedores de aviso (todos desligados)

- **WhatsApp:** `WHATSAPP_PROVIDER=evolution` (`EVOLUTION_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE`) ou `meta`
  (`META_PHONE_NUMBER_ID`, `META_TOKEN`, um `META_TEMPLATE_<CHAVE>` por modelo aprovado).
- **E-mail:** conta Resend, domínio verificado (SPF/DKIM), `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`.
- **Ordem segura:** habilitar o agendador com provedores desligados e olhar `/avisos` por um dia; ligar o e-mail antes do
  WhatsApp; usar o cartão "Enviar um teste" em `/avisos` antes de qualquer aviso real. Na primeira execução com provedor
  ligado sai um aviso de atraso para toda cobrança vencida hoje, inclusive muito antiga.

### 4.5 Ajustes de negócio (dono decide)

- **Regras de graduação** (`/regras-graduacao`): aulas e meses por faixa vêm com números **de exemplo**.
- **Geolocalização:** informar latitude, longitude e raio da academia em `/configuracoes` (sem isso o check-in fica desligado).
- **Aviso de ausência:** só entre 7 e 60 dias sem treinar, 08:00–09:00 BRT, máximo 10 novos por execução.
- **Atenção:** uma **cobrança de produto vencida torna o aluno `inadimplente`** (aparece "Procure um professor" na biometria
  e avisa o professor). Se não for o desejado, a mudança é no motor financeiro.
- **Termo de biometria** (`src/lib/biometric-term.ts`): **não passou por advogado**. Também não há exclusão automática
  dos dados faciais ao encerrar a matrícula. É dado pessoal sensível (LGPD).
- Notificações nativas do Asaas continuam ligadas; os avisos do portal são um segundo canal.

### 4.6 Biometria: operação

- Recadastrar o grupo piloto, rodar uma semana, olhar `desconhecido` / `facial_attempts_logs` e **calibrar**
  `LIMIAR_SIMILARIDADE`, `MARGEM_MINIMA`, `LARGURA_MIN_ROSTO` no `.env` do serviço. Fazer **backup** de `~/facial-vps/dados/`.
- Latência da rede da recepção até o servidor ainda não medida.

### 4.7 Problemas conhecidos

- `GraduationForm` (ficha individual): a RLS de `students` só libera escrita para a administração; professor
  provavelmente **não consegue graduar** por ali.
- `bun run lint` tem ~3000 erros pré-existentes (formatação); exigir zero novos só nos arquivos tocados.
- Adiados (menores): erros de gravação do resultado ignorados; Meta sem modelo do professor gera `falhou` de ruído; sem
  alerta ativo de falhas de envio; `sem_destino` sem botão de reenvio.

## 5. O que NÃO foi verificado de verdade

Só houve `tsc`, build e testes com banco simulado. **Nunca testado com:** câmera real, aluno real, Asaas real,
WhatsApp/e-mail reais, GPS real, banco e RLS reais, telas no navegador.

Pontos a olhar na primeira execução com banco real: embeds `students!inner(...)` com filtro em relação, o
`.or("return_date.is.null,...")` das suspensões, o embed `recado_alunos(count)` e o `upsert` com `onConflict`.
O `sendText` do Evolution segue a v2 da documentação; o formato de resposta pode variar.

## 6. Roteiro de teste (depois de publicar)

1. Aplicar as migrations, publicar, habilitar o agendador com provedores desligados e olhar `/avisos`.
2. Ligar e-mail e depois WhatsApp, cada um com "Enviar um teste" para o próprio telefone/e-mail do dono.
3. Matrícula de ponta a ponta com aluno de teste (Asaas em sandbox, se possível): PIX → tela confirma → boas-vindas.
4. Recado só para o aluno de teste: entrar com o login dele e ver o modal.
5. Graduação em massa com dois alunos de teste.
6. Geolocalização: check-in dentro e fora do raio, dentro e fora do horário de uma turma.
7. Ausência: aluno de teste com última presença entre 8 e 60 dias atrás, entre 08:00 e 09:00.
8. Biometria: cadastrar rosto → terminal → presença, com aluno real.

## 7. Antes de subir para o git

- O projeto local **não é um repositório git**. O repositório deve ser **privado** (dados de alunos, regras de negócio).
- `.env` na raiz tem só chaves públicas do Supabase (URL e chave publicável, usadas no navegador), mas **não está no
  `.gitignore`**. O Lovable costuma versionar esse arquivo; confirmar com o dono. Nunca versionar `SUPABASE_SERVICE_ROLE_KEY`,
  `ASAAS_API_KEY` ou qualquer segredo (ficam só no servidor).
- Remover antes de enviar o que for só local: `node_modules/`, `.output/`, `.tanstack/` (já ignorados, exceto `.output`
  e `.tanstack` que estão cobertos) e relatórios internos se não forem úteis (`AUDIT_FINAL_2C2.md`, `FINAL_REPORT_2C2.md`,
  `RESTORE_REPORT.md`, `audit-runner.js`).
- **Lovable:** se o projeto já está conectado ao Lovable, não reescrever histórico publicado; commits no branch conectado
  sincronizam com o editor. Não editar `vite.config.ts` para o deploy próprio.
- Na **Opção B** (4.2), enviar também o serviço **`facial-vps`** (repositório separado, privado, hoje sem remoto git); sem ele
  a biometria não funciona. Não subir `dados/` (fotos e banco de rostos) nem `.env`: já estão no `.gitignore` do serviço.

## 8. Comandos úteis

```bash
bun install            # dependências
bun run dev            # http://localhost:8080
bun run test           # testes (portão, junto com tsc e build)
bunx tsc --noEmit      # tipos
bun run build          # build padrão do Lovable (Cloudflare)
bash scripts/deploy-vps.sh   # deploy no servidor próprio (só se for usar a VPS)
```

## 9. Decisões já tomadas

- Reconhecimento no servidor; o PC da recepção só captura e exibe. Ninguém migra: todos recadastram o rosto.
- Supabase mantido (login + RLS + migrations são o app). Rostos ficam fora dele, no `facial-vps`; o Supabase guarda só
  vínculo, consentimento, auditoria e presença.
- O serviço facial não guarda nomes (só UUID). A imagem trafega para o servidor e não é guardada.
- Mensagens de bloqueio no terminal não dizem o motivo; nenhum texto para professor ou tela leva valor em reais.
- A regra de presença é uma só (`registrarPresencaFacial`), usada por biometria e geolocalização.
