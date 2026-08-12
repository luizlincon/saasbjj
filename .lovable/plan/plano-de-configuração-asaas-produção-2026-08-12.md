# Plano de Configuração Asaas Produção

Configuração e validação das credenciais de produção do Asaas, garantindo segurança total e integridade do sistema financeiro.

## 1. Configuração de Secrets
Solicitar e configurar as seguintes variáveis no Lovable Cloud (Secrets):
- `ASAAS_API_KEY`: Chave de API de produção.
- `ASAAS_WEBHOOK_TOKEN`: Token configurado no Asaas para validação do webhook.

## 2. Validação da Arquitetura Server-Side
Confirmar que as credenciais são utilizadas exclusivamente no servidor:
- `src/lib/payments/asaas.server.ts`: O `AsaasClient` deve ler `ASAAS_API_KEY` apenas via `process.env`.
- `src/routes/api/public/asaas-webhook.ts`: A validação do token deve usar `process.env["ASAAS_WEBHOOK_TOKEN"]`.
- Garantir que não há referências a `import.meta.env.VITE_ASAAS_*` (que vazariam para o frontend).

## 3. Verificação do Endpoint de Produção
Garantir que, em ambiente de produção, o sistema aponta para o domínio correto:
- API: `https://www.asaas.com/api/v3`
- Webhook: `https://appprogressive.lovable.app/api/public/asaas-webhook`

## 4. Testes Técnicos (Sem Cobrança Real)
Realizar verificações de runtime via script de teste no servidor:
- Validar presença das variáveis de ambiente.
- Testar conectividade básica com a API Asaas (ex: consulta de saldo ou status da conta, se disponível sem gerar cobrança).
- Validar que o bundle do frontend não contém as chaves (inspeção de build, se necessário).

## 5. Checklist de Segurança e Idempotência
- Confirmar que a constraint `UNIQUE` em `payment_events.asaas_event_id` está ativa.
- Verificar se os logs de erro não expõem as chaves em caso de falha na API.

## 6. Relatório Final
Entrega do relatório técnico conforme solicitado pelo usuário, sem expor os valores das chaves.

**NÃO ALTERAR:** Landing Page, Design, Banco de Dados (Estrutura), Preços, Lógica de Matrícula ou Identidade.
