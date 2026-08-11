# CHECKMAT FLOW — AUDITORIA FINAL DA CAMADA 2A

As correções F1–F5 foram declaradas concluídas.

NÃO faça novas implementações nesta etapa.

NÃO iniciar WhatsApp.

NÃO iniciar reconhecimento facial.

NÃO iniciar Camada 2B.

Quero verificar se as correções realmente funcionam no fluxo completo, e não apenas se o TypeScript compila.

---

## 1. F1 — SEMESTRAL E ANUAL

Auditar o fluxo real de checkout.

Testar:

### Guerreiro
Mensal: R$130
Semestral: R$720
Anual: R$1.320

### Competidor
Mensal: R$150
Semestral: R$870
Anual: R$1.560

### Elite
Mensal: R$220
Semestral: R$1.260
Anual: R$2.280

Confirmar diretamente no banco e na chamada ao Asaas:
* valor enviado;
* ciclo;
* vencimento;
* taxa de matrícula;
* total final.

IMPORTANTE:
O equivalente mensal NÃO pode ser cobrado como mensalidade em um contrato semestral/anual.

Mostrar evidência do valor efetivamente enviado ao Asaas.

---

# 2. F2 — ESTADO PENDENTE

Testar matrícula completa.

Antes do pagamento:
Resultado esperado:
* aluno NÃO é ativo;
* aluno NÃO é adimplente;
* matrícula não conta nos ativos;
* não libera acesso;
* cobrança fica pendente;
* sistema consegue identificar que existe uma matrícula aguardando pagamento.

Depois do pagamento confirmado pelo Asaas:
Resultado esperado:
* aluno → ATIVO;
* matrícula → ativa;
* pagamento → confirmado;
* dashboard atualizado.

Testar:

### PIX
Matrícula → pagamento → webhook → ativo.

### CARTÃO
Matrícula → pagamento → webhook → ativo.

Se o pagamento falhar:
* não ativar;
* manter estado pendente/falha adequado.

---

# 3. ABANDONO DO CHECKOUT

Testar:
1. iniciar matrícula;
2. criar checkout;
3. fechar navegador;
4. voltar depois.

Confirmar:
* não vira ativo;
* não cria aluno ativo;
* não duplica customer;
* não duplica cobrança;
* pode retomar o processo corretamente.

---

# 4. F3 — CARTÃO

Não considerar implementado apenas porque existe `creditCardToken`.

Verificar o fluxo REAL:
Frontend
→ tokenização segura
→ `creditCardToken`
→ server function
→ Asaas
→ cobrança
→ webhook
→ status.

Confirmar:
* onde o cartão é tokenizado;
* que o número completo nunca vai para o banco;
* que CVV nunca é armazenado;
* que nenhum dado sensível aparece no frontend após o processamento;
* que o token é utilizado somente no servidor;
* que o Asaas aceita a cobrança.

Se o Sandbox estiver configurado, executar teste real.
Se não estiver possível testar, declarar:
**CARTÃO NÃO TESTADO**
e explicar exatamente o motivo.

Não marcar como aprovado apenas pelo código.

---

# 5. F4 — JUROS E MULTA

Verificar diretamente o cálculo.
A configuração deve vir de:
`payment_settings`

Não aceitar valores hardcoded.

Testar pelo menos:
* multa 2%;
* juros 0,033% ao dia;
* 0 dias;
* 1 dia;
* 10 dias;
* 30 dias.

Verificar:
valor original ≠ valor atualizado.
Não sobrescrever o valor original.

---

# 6. F5 — WEBHOOK

Testar eventos reais ou sandbox.

Verificar:
* autenticação;
* persistência do evento;
* processamento;
* atualização de pagamento;
* atualização do aluno;
* idempotência.

Enviar o mesmo evento duas vezes.
Resultado: **um único processamento lógico.**

Testar evento inválido.
Resultado: não alterar financeiro.

Testar evento duplicado.
Resultado: não duplicar cobrança, pagamento ou status.

---

# 7. ORDEM DOS EVENTOS

Testar situação em que eventos chegam fora de ordem.
Exemplo: evento de pagamento chega depois de evento anterior.

Verificar se o sistema mantém o estado financeiro correto.
Não permitir que um evento antigo sobrescreva um estado mais recente sem justificativa.

---

# 8. DUPLICIDADE DE CHECKOUT

Testar:
* clique duplo;
* duas abas;
* refresh;
* retry;
* timeout.

Confirmar que não existem duplicados de:
* customer;
* subscription;
* payment;
* enrollment.

---

# 9. RESPONSÁVEL + VÁRIOS FILHOS

Testar um responsável com dois ou mais filhos.

Confirmar:
* um responsável;
* vários alunos;
* cada aluno com sua matrícula;
* financeiro corretamente vinculado;
* não criar customer Asaas duplicado sem necessidade.

Verificar também a regra de pagamento conjunto/individual.

Se essa parte ainda não estiver implementada, classificar como:
**NÃO IMPLEMENTADO**
Não criar agora.

---

# 10. REGRA DOS 10 DIAS

Confirmar que a taxa de R$80 continua sendo calculada no servidor depois das mudanças.

Testar:

### Primeiro vencimento ≤10 dias
Taxa: R$0

### Primeiro vencimento >10 dias
Taxa: R$80

Confirmar que a taxa também entra corretamente no total da primeira cobrança.

---

# 11. REGULARIZAÇÃO

Testar:
Inadimplente
→ Regularizar
→ cobrança
→ pagamento
→ webhook
→ ativo.

Não permitir:
botão “Pagar” → status ativo.
Somente confirmação real deve ativar.

---

# 12. DASHBOARD

Conferir os números diretamente com o banco.
Validar:
* ativos;
* inadimplentes;
* recebido;
* em aberto;
* receita.

Não aceitar números hardcoded.

---

# 13. PERMISSÕES FINANCEIRAS

### ADMIN
Pode ver valores.

### PROFESSOR
Não pode ver:
* valores;
* charges;
* payment_settings;
* receita;
* multa;
* juros.

Pode ver apenas:
* status;
* dias de atraso.

### ALUNO/RESPONSÁVEL
Somente os próprios dados.
Tentar acessar ID financeiro de outro aluno.

---

# 14. SEGURANÇA

Verificar:
* API key Asaas;
* webhook secret;
* creditCardToken;
* dados de cartão;
* endpoints financeiros;
* possibilidade de alterar preço;
* possibilidade de alterar status;
* possibilidade de marcar pagamento como confirmado;
* possibilidade de manipular taxa de matrícula.

Qualquer bypass financeiro deve ser 🔴 CRÍTICO.

---

# 15. BANCO

Verificar consistência entre:
* students;
* enrollments;
* charges;
* subscriptions;
* payment_events;
* asaas_customers.

Procurar registros órfãos.
Verificar foreign keys e constraints relevantes.

---

# RELATÓRIO FINAL

Não diga apenas “typecheck passou”.

Quero:

## ✅ TESTADO E APROVADO
## ⚠️ IMPLEMENTADO MAS NÃO TESTADO
## ❌ NÃO IMPLEMENTADO
## 🔴 CRÍTICOS
## 🟠 ALTOS
## 🟡 MÉDIOS
## 🔵 BAIXOS

Usar:
| ID | Severidade | Área | Problema | Evidência | Impacto |
| -- | ---------- | ---- | -------- | --------- | ------- |

## EVIDÊNCIAS

Para cada teste financeiro, informar o resultado real.
Especialmente:
* valor enviado ao Asaas;
* status antes do pagamento;
* status depois do webhook;
* comportamento do cartão;
* comportamento do PIX;
* evento duplicado;
* comportamento de abandono;
* cálculo da taxa de R$80.

## DECISÃO FINAL

Classificar a Camada 2A como:
**APROVADA**
ou
**NÃO APROVADA**

Só considerar APROVADA se os fluxos financeiros críticos tiverem sido realmente testados.

Não iniciar a próxima camada até essa aprovação.
