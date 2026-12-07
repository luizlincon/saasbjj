# Checkmat Quest — Relatório final (Fases 1 a 10)

Gamificação dentro do portal Progressive BJJ: **uma aba só** (`/checkmat-quest`, administração em `/quest-admin`), sem outro login,
cadastro ou sistema de presença. Branch `feat/checkmat-quest-fase-1`.

## 1. Arquitetura
- TanStack Start (React 19, SSR) + Supabase. Regras puras em `src/lib/*`; leitura/escrita em `src/services/*.server.ts` (service role);
  server functions em `*.functions.ts` (escopo por `alunosDoUsuario`, permissões por `exigirPermissaoDoUsuario`/administração).
- Nada de regra no navegador: o cliente manda ids/códigos, o servidor recalcula (cupom de desafio, sorteio de baú, passo de graduação).
- Atomicidade no banco para o que não pode duplicar: `creditar_gas`, `aprovar_desafio`, `abrir_bau`, `equipar_item`, `ajustar_gas`, `reservar`.
- Idempotência por chave única (GÁS, conquistas, baús, aprovações). Concessões "preguiçosas" na leitura (medalhas, baús, desafio do dia) nunca derrubam a tela.

## 2. Banco de dados (migrations, só aplicáveis pelo Lovable/Supabase)
| Migration | Fase | Conteúdo |
|---|---|---|
| 20261205100000_checkmat_quest_gas | 2 | extrato de GÁS, gatilho em `attendance` |
| 20261205110000_quest_desafios | 3 | config, tarefas, desafios, aprovações |
| 20261205120000_quest_medalhas | 5 | catálogo e conquistas |
| 20261205130000_quest_baus | 6 | categorias, itens, baús, coleção, `abrir_bau` |
| 20261205140000_quest_personalizacao | 7 | itens equipados, `equipar_item`/`desequipar_slot` |
| 20261205150000_quest_ranking | 8 | autorização Kids, metas, gatilho de proteção |
| 20261205160000_quest_admin | 9 | parâmetros, auditoria imutável, `ajustar_gas` |
Nenhuma é destrutiva. Sem elas, cada seção cai para um estado seguro ("em breve", padrões).

## 3. Funcionalidades por fase
1–2 aba, painel do jogador, GÁS (10 por presença) · 3 Desafios Kids com TOKEN do responsável · 4 Graduação real (1 grau a cada 4 meses, 4 graus
por faixa; fim de ciclo só marca "pronto para avaliar", quem confirma é a equipe) · 5 Medalhas · 6 Baús por marcos de GÁS (não gastam GÁS) ·
7 Personalização do Frenzy em camadas (faixa real sempre por último) · 8 Ranking Kids/adulto por período e Minha Evolução ·
9 Parâmetros, auditoria, ajuste manual de GÁS, painel da equipe · 10 Polimento: sons opcionais, textos Kids × adulto, toque de 44 px,
animações leves, paralelização e carregamento sob demanda.

## 4. Testes
- `bunx vitest run`: **2163 testes passando**. `bunx tsc --noEmit`: limpo. Build padrão: ver seção 8.
- Fase 10 adicionou: `quest-som.test.ts` (12), `quest-textos.test.ts` (7), `checkmat-quest-desempenho.server.test.ts` (5).
- `fakeSupabase` ganhou medição de consultas simultâneas.

## 5. Segurança
- RLS/gatilhos: autorização do ranking Kids protegida (`proteger_autorizacao_ranking`); auditoria só cresce (barra UPDATE/DELETE/TRUNCATE).
- TOKEN (4 últimos dígitos do telefone do responsável) conferido só no servidor, 5 erros em 15 min bloqueiam; nunca chamado de "senha".
- Itens, medalhas e baús são cosméticos: nunca alteram faixa, grau, presença ou financeiro. Painel da equipe é leitura pura e sem valores financeiros.
- Sons: desligados por padrão, só no aparelho, nada vai ao servidor.

## 6. Responsividade e desempenho (Fase 10)
- Medido em 320, 375 e 414 px: sem rolagem horizontal; botões e campos com 44 px no celular.
- Montagem da tela do aluno: leituras independentes em paralelo (medido ~289 → ~154 ms no cenário de teste com atraso simulado).
- Personalizar e abas pesadas do admin carregam sob demanda; o chunk da rota do Quest cresceu ~9 KB (controle de som e textos).
- Animações só de `transform`/`opacity`, todas desligadas em "reduzir movimento".

## 7. Bugs encontrados e corrigidos no caminho
Faixa preta com menos de 4 graus entrava na contagem de ciclo · chave do cache do ranking era constante (resultado errado ao trocar de período) ·
buraco de RLS permitia ao aluno ligar a própria autorização Kids · cliente importava constante de arquivo `.server` · colisão de nome de prop (`brilho`) ·
`any` implícito em teste.

## 8. Pendências e limitações (honestas)
- **SQL nunca executado em banco real** (migrations, gatilhos, `abrir_bau`, `equipar_item`, `ajustar_gas`, auditoria): validar no Supabase de teste antes de produção.
- Abas administrativas (Parâmetros, Ajuste de GÁS, Auditoria, Baús, Medalhas) não foram abertas em navegador; só testes e tipos.
- Sons não puderam ser ouvidos no painel de prévia (verificados estado, persistência e regras de não tocar atrasado/escondido).
- Arte vetorial dos itens é mais simples que o Frenzy 3D; `quest_itens.camada_imagem` permite trocar por PNG sem código.
- Não há variante redimensionada do Frenzy (sem ferramenta de imagem); a imagem de 441 px já está na medida.
- `students_self_update` ainda deixa o aluno editar a própria faixa/status/nascimento pelo navegador (fora do escopo do Quest, sinalizado).
- Desafios e medalhas não somam pontos no ranking (decisão adiada).
- Lint: ~3000 erros pré-existentes (prettier); um `any` em `_admin.quest-admin.tsx` e um aviso de fast-refresh em `DesafioDoDia` são anteriores à Fase 10.

## 9. Evidências
Prévia local isolada (`.preview-graduacao`, porta 5174) com as telas do Quest e do Gorila; medições de largura, alvos de toque, consultas simultâneas e tamanhos de chunk feitas nessa prévia.
