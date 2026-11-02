# Checkmat Hub

PROMPT 1 — APP PROGRESSIVE BJJ

Crie um aplicativo web completo chamado App Progressive BJJ.

1. O QUE É O PRODUTO

O App Progressive BJJ será um sistema interno de gestão para uma única academia de Jiu-Jitsu, a Progressive / Checkmat.

IMPORTANTE:

Não é SaaS.

Não será vendido para outras academias.

Não criar multi-tenant.

Não criar múltiplas academias.

Não criar múltiplas unidades.

Não criar sistema para várias contas Asaas.

Existe apenas uma academia e uma conta Asaas.

O sistema foi pensado inicialmente para aproximadamente 100 alunos, mas 100 NÃO é limite do sistema.

O sistema deve ser simples, rápido e muito mais enxuto que sistemas como Next Fit.

O objetivo é criar um verdadeiro sistema operacional da academia, centralizando:

Matrículas

Alunos

Responsáveis

Planos

Turmas

Professores

Presenças

Financeiro

Inadimplência

Contratos

WhatsApp

Reconhecimento facial

Graduação

Dashboard

2. IDENTIDADE VISUAL — CHECKMAT BRASIL

Todo o sistema deve utilizar a identidade visual da Checkmat Brasil.

Referência oficial:
https://checkmatbrasil.com.br/

Não criar uma identidade visual genérica de academia.

Tipografia

Títulos e destaques

Instrument Serif

Fallback:
Georgia, serif

Interface e textos

Instrument Sans

Fallback:
Arial, system-ui, sans-serif

Números e elementos técnicos

JetBrains Mono

Fallback:
monospace

Paleta

Vermelho

Principal: #FB2C36

Vermelho corporativo: #E40014

Vermelho profundo: #460809

Vermelho claro: #FFE2E2

Dourado

Principal: #FFD236

Claro: #FEF3C6

Escuros

#000000

#090909

#111315

#15191D

#171717

#242424

#3A3A3A

Claros

#FFFFFF

#FCFCFC

#FAFAFA

#F5F5F5

#F3F3F3

Cinzas

#A1A1A1

#858585

#717171

#555555

NÃO usar azul ou roxo na interface.

Criar um Design System consistente para todo o produto.

A identidade deve aparecer em:

Landing page

Login

Cadastro

Dashboard

Área do aluno

Área do professor

Financeiro

Matrícula

Planos

Turmas

Terminal facial

Relatórios

Configurações

O resultado deve parecer um produto premium da própria academia, e não um template administrativo com uma logo adicionada.

3. TECNOLOGIA

Utilizar:

React

TypeScript

Tailwind

shadcn/ui

Supabase

PostgreSQL

Supabase Auth

Row Level Security

Arquitetura preparada para integração Asaas

Criar componentes reutilizáveis.

Priorizar código limpo, modular e escalável.

Não colocar credenciais ou secrets no frontend.

4. PERFIS DE USUÁRIO

Criar três níveis principais:

ADMINISTRADOR

Inicialmente existem apenas dois administradores:

Luiz

Sócio

Ambos possuem exatamente o mesmo nível de acesso.

Acesso completo.

PROFESSOR

Professor possui acesso limitado às próprias turmas.

Pode:

Visualizar suas turmas

Visualizar seus alunos

Registrar informações de graduação

Registrar observações internas

Visualizar presença

Visualizar status financeiro

Saber se está adimplente ou inadimplente

Enviar cobrança pelo WhatsApp

Professor NÃO pode:

Ver valores financeiros

Alterar cobranças

Alterar planos financeiros

Acessar alunos de outras turmas

Acessar configurações administrativas

ALUNO / RESPONSÁVEL

Acesso somente aos próprios dados.

Login:

E-mail + senha

Não habilitar login Google.

Recuperação de senha:

link enviado por e-mail.

5. LANDING PAGE

Criar uma página inicial pública moderna e premium.

Mostrar:

Identidade da academia

Apresentação

Benefícios

Horários

Os três planos disponíveis

CTA para matrícula

IMPORTANTE:

A landing page deve mostrar os nomes e características dos planos, mas NÃO mostrar os preços.

CTA:

QUERO ME MATRICULAR

6. PLANOS

Criar os seguintes planos:

CHECKMAT GUERREIRO 2x

2 vezes por semana.

Mensal

R$ 130/mês

Semestral

R$ 720 total
R$ 120/mês x 6

Anual

R$ 1.320 total
R$ 110/mês x 12

CHECKMAT COMPETIDOR 3x

3 vezes por semana.

Mensal

R$ 150/mês

Semestral

R$ 870 total
R$ 145/mês x 6

Anual

R$ 1.560 total
R$ 130/mês x 12

CHECKMAT ELITE ILIMITADO

Treinos ilimitados.

Mensal

R$ 220/mês

Semestral

R$ 1.260 total
R$ 210/mês x 6

Anual

R$ 2.280 total
R$ 190/mês x 12

Todos os planos possuem taxa de adesão normal grátis.

7. MATRÍCULA

A matrícula deve ser um wizard extremamente simples.

O cliente deve conseguir fazer tudo sozinho pelo celular.

O professor só ajuda em casos excepcionais.

Não criar formulário gigante.

Campos obrigatórios:

Nome

Telefone

E-mail

CPF

Data de nascimento

Endereço completo NÃO é obrigatório.

Outros dados podem ser opcionais.

Fluxo:

Dados pessoais

Identificação de maior/menor

Plano

Turmas

Data de vencimento

Pagamento

Contrato

Aceite

Captura facial

Matrícula concluída

8. RESPONSÁVEIS E FILHOS

Se a pessoa cadastrada for menor:

O responsável faz todo o cadastro.

O responsável será titular:

Da conta

Do pagamento

Do contrato

Um responsável pode cadastrar vários filhos/alunos.

Pode selecionar:

PAGAR TODOS

ou

PAGAR INDIVIDUALMENTE

Cada aluno mantém seu próprio:

Plano

Matrícula

Presença

Histórico

Graduação

Financeiro

9. TURMAS

Administrador pode criar:

Nome

Dias

Horário

Professor

Não existe limite de alunos por turma no MVP.

Plano determina frequência:

Guerreiro:
2 horários

Competidor:
3 horários

Elite:
todos os horários disponíveis

O aluno pode trocar posteriormente suas turmas dentro das opções permitidas pelo plano.

10. VENCIMENTO

Administrador configura quais datas estarão disponíveis.

Exemplo:

Dia 05

Dia 10

Dia 15

Dia 20

O cliente escolhe uma das datas.

Não existe pró-rata.

11. TAXA DE MATRÍCULA

Regra:

Comparar a data da matrícula com o primeiro vencimento.

Se o primeiro vencimento estiver:

até 10 dias:

não cobrar taxa de matrícula.

acima de 10 dias:

cobrar:

R$ 80,00 de taxa de matrícula.

O cliente não vê nenhuma opção de negociação.

Não existe botão de negociação no cadastro.

Negociação é exclusivamente interna, caso o cliente posteriormente entre em contato.

12. ASAAS

Utilizar somente a conta Asaas da própria academia.

Não criar estrutura multi-Asaas.

Formas:

PIX recorrente

Cartão de crédito recorrente

A recorrência deve ser automática.

Utilizar webhooks do Asaas para atualizar:

Pagamento

Vencimento

Inadimplência

Regularização

Cancelamento

Status da matrícula

Nunca colocar credenciais Asaas no frontend.

Preparar estrutura segura para secrets e webhooks.

13. STATUS DO ALUNO

Criar estados:

ATIVO / ADIMPLENTE

INADIMPLENTE

SUSPENSO

INATIVO

CANCELADO

Quando o pagamento vencer:

imediatamente:

ATIVO → INADIMPLENTE

Quando o Asaas confirmar pagamento:

INADIMPLENTE → ATIVO / ADIMPLENTE

Não existe período de tolerância.

14. DASHBOARD ADMINISTRATIVO

Criar um dashboard extremamente simples e poderoso.

O administrador deve entender a situação da academia em poucos segundos.

Cards:

ALUNOS ATIVOS

Quantidade atual.

INADIMPLENTES

Quantidade.

Clicar abre lista.

RECEITA

Receita do período.

RECEBIDO

Pagamentos confirmados.

EM ABERTO

Valores pendentes.

PRESENÇAS HOJE

Quantidade.

OPORTUNIDADES

Alunos treinando acima do plano.

ALERTAS

Cobranças, contratos, reconhecimento facial etc.

15. INADIMPLÊNCIA

Quando entrar em inadimplência:

Sai imediatamente dos ativos

Não conta como aluno ativo

Facial fica bloqueado

Aparece no dashboard

Pode receber cobrança WhatsApp

Lista ordenada por:

maior número de dias em atraso primeiro.

Mostrar:

Nome

Plano

Vencimento

Dias em atraso

Status

Botão WhatsApp

Não mostrar filtro por professor/turma nessa tela.

16. JUROS E MULTA

Administrador poderá configurar:

Multa fixa %

Juros por dia %

Sistema calcula internamente:

Valor original

Multa

Juros

Valor atualizado

Na mensagem para o aluno NÃO mostrar cálculo de juros.

Mensagem deve ser simples:

“Olá, {{nome}}. Identificamos que sua mensalidade está em atraso há {{dias_atraso}} dias. Para evitar a incidência de juros e manter seu acesso à academia, recomendamos regularizar o pagamento o quanto antes.”

17. REGULARIZAÇÃO

Criar página própria dentro do sistema.

Aluno acessa:

REGULARIZAR AGORA

Visualiza somente a cobrança vencida.

Pagamento:

PIX

Cartão

Após confirmação do Asaas:

pagamento confirmado

status volta para adimplente

acesso facial liberado

Não enviar confirmação automática pelo WhatsApp.

18. WHATSAPP

Administrador poderá configurar modelos de mensagens.

Permitir:

Criar

Editar

Ativar

Desativar

Modelos:

3 dias antes

Dia do vencimento

Inadimplência

Bloqueio

Outros

Usar variáveis:

{{nome}}

{{plano}}

{{data}}

{{dias_atraso}}

{{link_regularizacao}}

Professor pode clicar:

COBRAR PELO WHATSAPP

Sistema utiliza automaticamente o modelo configurado.

Registrar:

Data

Hora

Quem iniciou

19. RECONHECIMENTO FACIAL

MVP começa utilizando celular/tablet disponível.

Arquitetura deve permitir posteriormente uma tela fixa com webcam na recepção.

Objetivo:

Câmera contínua.

O aluno passa.

Sistema identifica automaticamente.

Não precisa clicar.

Não precisa parar.

Não precisa escanear.

Pode haver várias pessoas passando.

Internet obrigatória no MVP.

Quando identificado:

Registrar presença automaticamente.

Apenas uma presença por aluno por dia.

Se não reconhecer:

Mostrar:

ALUNO NÃO IDENTIFICADO

Não registrar presença.

Registrar o evento.

No fim do dia:

Relatório de não identificados.

Permitir atualizar/capturar nova foto facial.

A captura facial inicial acontece durante a matrícula.

Priorizar precisão e qualidade da captura.

A arquitetura deve considerar segurança, consentimento e LGPD para dados biométricos.

Não armazenar vídeos desnecessariamente.

20. PRESENÇA

Registrar:

Aluno

Data

Horário

Turma quando aplicável

Origem: facial/manual

Não duplicar presença no mesmo dia.

21. UPGRADE

Sistema compara:

Plano contratado

versus

frequência real.

Se aluno estiver treinando acima da frequência contratada:

gerar:

OPORTUNIDADE DE UPGRADE

Sistema sugere automaticamente o plano mais adequado.

Exemplo:

Competidor 3x

Aluno treinando 4x/semana

→ sugerir Elite Ilimitado.

A sugestão aparece para:

Administrador

Professor da turma

Não enviar automaticamente para o aluno.

22. PROFESSORES

Administrador cadastra:

Nome

Telefone

E-mail

Senha inicial

Turmas

Professor pode alterar:

Dados básicos

Senha

Professor acessa apenas suas turmas.

Professor pode:

Ver alunos

Ver presença

Registrar graduação

Registrar observações internas

Ver status financeiro

Cobrar via WhatsApp

Professor NÃO vê valores financeiros.

23. CANCELAMENTO

Somente administrador pode cancelar.

Ao cancelar:

Cancelar cobranças futuras no Asaas

Bloquear facial

Matrícula fica cancelada

Não apagar histórico.

Manter:

Pagamentos

Presenças

Graduação

Contratos

Matrículas anteriores

Um aluno pode possuir várias matrículas históricas.

Administrador pode reativar um aluno criando nova matrícula/plano.

24. SUSPENSÃO

Administrador pode suspender temporariamente.

Registrar:

Data inicial

Data de retorno

Motivo interno

Durante suspensão:

Bloquear acesso

Pausar cobrança

Manter histórico

Na data de retorno:

Retomar cobrança

Reativar condições

25. GRADUAÇÃO

Criar estrutura simples para Jiu-Jitsu:

Faixa

Grau

Data

Professor

Histórico

Professor poderá registrar evolução/graduação.

Não criar sistema complexo de competição neste MVP.

26. CONFIGURAÇÕES

Administrador poderá configurar:

Nome da academia

Logo

Contatos

Endereço

WhatsApp

Horário de funcionamento

Dias sem aula

Feriados

Datas de vencimento

Mensagens WhatsApp

Multa

Juros

27. BANCO DE DADOS

Criar estrutura inicial para:

profiles

students

guardians

guardian_students

teachers

plans

classes

class_enrollments

enrollments

attendance

contracts

contract_acceptances

asaas_customers

subscriptions

charges

payment_events

facial_profiles

facial_events

whatsapp_templates

whatsapp_logs

graduation_history

suspensions

academy_settings

payment_settings

Aplicar RLS e permissões corretamente.

28. EXPERIÊNCIA VISUAL

O sistema deve ser:

Premium

Minimalista

Esportivo

Moderno

Rápido

Mobile-first

Extremamente intuitivo

Não exagerar em cards.

Não criar telas cheias de informações.

Priorizar:

clareza → ação → resultado.

Use vermelho para ações importantes.

Use dourado para destaques especiais.

Use preto e branco para estrutura.

Utilize Instrument Serif em títulos estratégicos e Instrument Sans no restante.

JetBrains Mono para números e métricas quando fizer sentido.

29. ORDEM DE CONSTRUÇÃO

Nesta primeira etapa, construa a fundação real do aplicativo:

Design System Checkmat

Layout global

Landing page

Autenticação

Perfis e permissões

Banco Supabase

Dashboard administrativo

Cadastro de alunos

Planos

Turmas

Área do aluno

Área do professor

Deixe as integrações externas (Asaas, WhatsApp e reconhecimento facial) preparadas de forma modular para implementação nas próximas etapas.

NÃO simular integrações como se fossem reais.

NÃO inventar credenciais.

NÃO criar dados fictícios como se fossem dados reais.

O objetivo desta primeira construção é estabelecer uma base profissional, funcional e escalável para o App Progressive BJJ.

Antes de finalizar, verifique responsividade, navegação, estados vazios, loading, erros e permissões.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://appprogressive.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/02fdf6cb-3bbe-482f-b685-5bac8821dc08).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
