# Checklist de Melhoria do Fluxo de Matrícula (Checkmat Flow)

O objetivo é otimizar a experiência do usuário (UX), corrigir a atomicidade do cadastro (evitar órfãos) e garantir que as regras de negócio de cobrança e frequência sejam aplicadas corretamente.

## 1. Fundação e Estado
- [ ] Refatorar o estado local do wizard em `src/routes/matricula.tsx` para suportar o fluxo condicional (4 ou 5 etapas).
- [ ] Implementar o salto automático da etapa "Responsável" para alunos >= 18 anos.
- [ ] Ajustar o `STEPS` dinamicamente com base na idade calculada a partir da `birth_date`.

## 2. Experiência do Cliente (UX)
- [ ] **Stepper Inteligente:** Atualizar o indicador de progresso para exibir "Passo X de Y" (ex: 1 de 4 para adultos, 1 de 5 para menores).
- [ ] **Mobile First:** Garantir que o stepper e os cards sejam amigáveis em telas pequenas, usando `inputMode="numeric"` onde apropriado.
- [ ] **Ciclos e Preços:** Melhorar a linguagem comercial (ex: "Semestral — 6 meses").
- [ ] **Vencimento:** Adicionar explicação simplificada para a escolha do dia.
- [ ] **Resumo de Pagamento:** Criar um card de resumo detalhado e transparente antes do checkout.

## 3. Regras de Negócio
- [ ] **Turmas:** Remover a limitação de seleção por frequência (permitir seleção livre de horários preferidos).
- [ ] **Taxa de Matrícula:** Sincronizar o cálculo do frontend com o backend (via helper centralizado em `src/lib/billing.ts`).
- [ ] **Frequência:** Reforçar que a escolha de turmas é apenas preferencial e não limita o acesso biométrico.

## 4. Segurança e Atomicidade
- [ ] **Proteção contra Órfãos:** Agrupar a criação de Aluno, Responsável, Matrícula e Turmas em uma única operação lógica (ou estado pendente) para evitar registros inativos se o Asaas falhar.
- [ ] **Idempotência:** Adicionar estados de carregamento e desabilitar botões durante o processamento para evitar cobranças duplicadas.
- [ ] **Preservação:** Manter a Landing Page (`src/routes/index.tsx`) e a identidade visual intactas.

## Detalhes Técnicos

### Arquivos a serem modificados:
- `src/routes/matricula.tsx`: Lógica do wizard, stepper dinâmico, telas de planos/turmas e resumo.
- `src/services/enrollment.functions.ts`: Validação de preço e integração Asaas (verificar se o retorno do checkout é suficiente para manter a atomicidade).
- `src/lib/billing.ts`: Garantir que `signupFeeFor` e `firstDueDate` são as únicas fontes de verdade.

### Fluxo Adulto (4 Passos):
1. Aluno -> 2. Plano -> 3. Turmas -> 4. Pagamento

### Fluxo Menor (5 Passos):
1. Aluno -> 2. Responsável -> 3. Plano -> 4. Turmas -> 5. Pagamento
