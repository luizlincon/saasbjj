# FlowFight Academy (SaaS): o que foi feito

Documento de passagem com tudo o que foi construído e decidido na transformação do sistema de uma única academia
(Checkmat Hub / Progressive BJJ) no SaaS multi-academia **FlowFight Academy**. Escrito em 2026-12-21.
Detalhes técnicos de cada peça ficam no `CLAUDE.md`; aqui está o panorama, as decisões e o que falta.

- Repositório: `github.com/luizlincon/saasbjj`
- Branch de trabalho: `landing-saas` (enviada ao GitHub, **sem PR aberto**). PRs #1 (`rebrand-flowfight-academy`) e
  #2 (`saas-fase5-cobranca`) estão abertos e sem merge.
- Marca: branco, vermelho FlowFight (`oklch(55% .22 27)`), fonte Figtree, como em www.flowfight.com.br.

## 1. Linha do tempo (commits)

| Commit | O que entrou |
|---|---|
| `0aa05ce` | Fundação e isolamento multi-academia (fases 1 e 2): `academias`, `academia_membros`, `saas_donos`, `academia_id` em todas as tabelas, RLS restritiva `tenant_isolamento`. |
| `5a55038` | Fase 3a: cliente de serviço escopado por academia (`supabaseAdmin`), contexto por requisição, webhooks e timer por academia. |
| `80cb11c` | Fase 3b: academia nas páginas públicas pelo slug (`?a=`, cookie), cartaz e links de anúncio, webhook da YouDraw por pedido. |
| `b247e5f` | Fase 4: criar academia (`/criar-academia`), Asaas por academia (chave cifrada, token de webhook por hash), PKs naturais por academia. |
| `08354d7` | Rebrand para FlowFight Academy (paleta, fonte, logo e textos). |
| `cf186da`, `a92167f`, `85d7551` | Fase 5: planos, assinatura, limite de alunos, modo somente leitura, cobrança das academias pelo Asaas da plataforma, tela `/assinatura`, faixa de cobrança e painel `/saas`. |
| `4ef5efc` | Landing SaaS, WhatsApp por academia (instância própria na Evolution), biometria por academia, auditoria de lógica e correções. |
| `70d142a` | Fase 7: onboarding da academia nova (`/primeiros-passos`, lembrete no topo). |
| `a995328` | Fase 8: conta Asaas da academia aberta pelo sistema (subconta), webhook automático e comissão opcional por split. |
| `57578f3` | Landing de conversão (animações, calculadora de atraso, painel animado), FlowQuest/Flowzinho, selo dourado legível. |
| `784be50`, `10994e5` | Planos definitivos (ver seção 3). |
| `da9c504` | Logo oficial do site, símbolo, favicon e ícones do app; função da calculadora movida para `src/lib`. |
| `1cc9fc9` | Migration `menor_privilegio` tolerante ao Supabase hospedado. |

## 2. Arquitetura multi-academia

- **Stack:** TanStack Start (React 19, SSR), Supabase, Tailwind v4, bun. Node 22+ no servidor.
- **Isolamento:** toda tabela de dados tem `academia_id`; política RLS restritiva `tenant_isolamento`; `academia_atual()`
  vem de `academia_membros`. O `supabaseAdmin` do servidor é escopado e lança `SemAcademiaError` sem contexto
  (falha fechado); `supabaseAdminBruto` é o cliente sem filtro, só para cadastro de academias.
- **De onde vem a academia:** usuário logado usa a dele (`app_metadata.academia_id`, escrito só pelo servidor);
  visitante usa `x-academia`, `?a=<slug>` ou o cookie; com uma só academia no banco, usa ela.
- **Academia nº 1** (`00000000-0000-0000-0000-000000000001`, "FlowFight Academy") é a de demonstração e a única que usa as
  contas globais do `.env` (Asaas, WhatsApp, repasse).
- **Cobrança:** teste de 14 dias, 7 dias de carência, suspensão automática (`suspenderInadimplentes`), webhook do Asaas da
  plataforma em `/api/public/saas-asaas-webhook`, modo somente leitura (402) para conta suspensa.
- **Por academia:** Asaas (chave cifrada AES-256-GCM, ou subconta aberta pelo sistema), WhatsApp (instância `fa-<16 hex>`),
  biometria (token v2 com a academia dentro, cabeçalho `X-Academia-Id`, um único serviço `facial-vps` para todas).
- **Wellhub** saiu do escopo (o código só vale para a academia nº 1).

## 3. Planos (decisão final)

| Plano | Preço | Limite de alunos |
|---|---|---|
| Inicial | Grátis | até 10 |
| Star | R$ 15,99/mês | até 25 |
| Pro | R$ 39,99/mês | até 50 |
| Ilimitado | R$ 49,99/mês | sem limite |

- Migration `20261219140000_saas_planos_com_gratis.sql`. Teste grátis de 14 dias com limite de 50 alunos.
- Plano de preço 0 não cria cliente nem assinatura no Asaas, cancela assinatura paga existente e deixa a academia `ativa`.
- Nunca troca para plano com limite menor que o número de alunos atuais.
- Atenção: a tarifa do Asaas por cobrança Pix (cerca de R$ 1,99, a confirmar) pesa muito nos planos baixos.

## 4. Landing page

Rota `/` refeita para o dono de academia: título "Pare de cobrar aluno no WhatsApp.", painel animado que "trabalha
sozinho", seção de dores, **calculadora de atraso** (só aritmética com os números do dono), funcionalidades, "o dinheiro cai
na conta da academia", seção do **Flowzinho/FlowQuest**, passo a passo de início, planos, perguntas e CTA final, com barra
fixa no celular. Animações só de `transform`/`opacity`, com fallback para "reduzir movimento". Nada de prova social inventada;
dados de exemplo são rotulados.

## 5. Marca e jogo

- **Logo:** o arquivo oficial de flowfight.com.br (`public/flowfight-logo.png`, baixado com sua autorização) sobre placa
  escura, porque o "Flow" é branco; símbolo recortado (`flowfight-simbolo.png`); favicon e ícones do app gerados dele.
- **FlowQuest** (antes Checkmat Quest) e **Flowzinho** (antes Frenzy): trocados só nos textos visíveis. Rotas, tabelas
  `quest_*`, componentes e o arquivo `frenzy.webp` mantêm os nomes antigos. A arte do mascote foi limpa para tirar
  "CHECKMAT", "PROGRESSIVE BJJ" e "FRENZY"; sobrou o desenho de coroas, que pode ser marca antiga.

## 6. Pesquisas e decisões comerciais

- **Receber a mensalidade das academias:** recomendado o **Asaas** (já integrado, subcontas). Woovi fica como segundo trilho
  Pix possível. Nenhum dos dois paga bônus por abertura de conta, só comissão por transação.
- **Dinheiro do aluno não passa pela conta do dono do SaaS:** cai direto na subconta da academia; a mensalidade do SaaS é
  cobrada à parte (Fase 5). Comissão por split é opcional.
- **Asaas:** subconta exige conta-mãe PJ; limites regulatórios (10 subcontas, R$ 2.000 por subconta, 60 dias) a validar.
- **Woovi:** Pix 0,80% (mín. R$ 0,50, máx. R$ 5,00) ou R$ 0,85 fixo; programa de parceiros exige PJ; caminho do dinheiro no split
  não confirmado.
- Ranking das alternativas: Asaas, depois Efí, depois Iugu. Perguntas para os times comerciais estão no `CLAUDE.md`.

## 7. Infraestrutura (levantamento só de leitura)

- **VPS `179.66.137.106`** (Hostinger, Ubuntu 24.04): 1 vCPU, 3,9 GB de RAM, 36 GB livres. Roda a produção da Progressive
  (portal e `facial-vps`). Serve para um piloto pequeno do SaaS, sem biometria pesada.
- **`2.25.82.224`:** acesso negado com a chave disponível. **`nexus`:** rede local, sem resposta.
- Recomendação: piloto na VPS atual só com o portal; para vender, VPS nova (2 a 4 vCPU, 8 GB) e, se houver biometria,
  o `facial-vps` separado.

## 8. Ambiente de teste (Supabase na nuvem)

- Projeto `flowfight-saas`, criado na organização **"Desafio Testes"** (vazia), sem tocar na "luizlincon's Org".
- As **119 migrations** foram aplicadas com sucesso (113 tabelas). Foi preciso corrigir `menor_privilegio` (negada para o papel
  `supabase_admin` no hospedado).
- Contas de teste: dono do SaaS (`dono.saas@flowfight.test`, em `saas_donos`) e dono da "Academia Teste"
  (`dono.academia@flowfight.test`, papéis `admin` e `admin_master`). **As senhas e chaves ficam só no `.env.local`**
  (ignorado pelo Git), nas variáveis `TESTE_*`. O login das duas contas foi confirmado na API.
- **Falta:** colar a chave `service_role` em `SUPABASE_SERVICE_ROLE_KEY` no `.env.local` para o app subir contra esse projeto.

## 9. Verificações

`bun x tsc --noEmit` limpo; `bun run test` com 218 arquivos e 2.773 testes passando; `bun run build` ok. O linter tem cerca de
3.000 erros antigos de formatação (nenhum novo). A landing foi conferida no navegador em 1440 e 390 px.

## 10. Pendências e riscos

1. Colar a `service_role` e abrir o `/saas` e o painel com as contas de teste.
2. Decidir a hospedagem (piloto na VPS atual ou VPS nova), domínio (`app.flowfight.com.br`), DNS e e-mail.
3. Abrir PR da `landing-saas`; decidir o destino dos PRs #1 e #2.
4. Validar no sandbox do Asaas: `POST /accounts`, `POST /webhooks`, split e limites regulatórios; CNPJ da plataforma.
5. Confirmar a taxa vigente de Pix do Asaas frente aos planos de R$ 15,99 e R$ 39,99.
6. `academia_pode_escrever()` ainda não está ligada às políticas RLS (o bloqueio de conta suspensa vale só pelas server functions).
7. O e-mail de `auth.users` é único no sistema todo: a mesma pessoa não tem login em duas academias.
8. Marca por academia (nome, logo, cor) nas páginas públicas; aviso de pedido da loja ao dono só na academia nº 1.
9. Rever a arte do Flowzinho (as coroas) e o ícone do app (gerado por recorte automático, conferir no celular).
10. Próxima fase ainda sem decisão: marca por academia, PR e go-live, validação em Postgres local, bloqueio de escrita no banco.
11. Nada disso foi testado contra Asaas, WhatsApp, YouDraw ou Meta reais.
