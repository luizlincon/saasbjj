# Plano de Implementação — FASE BIOMETRIA 1

Implementação de sincronização de perfis e diagnóstico de match no Terminal de Biometria, garantindo observabilidade técnica sem alterar algoritmos core.

## 1. Auditoria de Código (Concluída)
- **Localização:**
    - `getEligibleFacialProfiles`: `src/services/biometrics/recognition.functions.ts`
    - Memória no Terminal: `TerminalPage` em `src/routes/terminal.tsx` (estado `profiles`)
    - Carregamento inicial: `useEffect` linha 61 em `src/routes/terminal.tsx`
    - Disparo de frames: `window.setInterval` em `src/components/biometrics/TerminalCamera.tsx` (1000ms)
    - Chamada `findMatch`: `handleFrame` em `src/routes/terminal.tsx`
    - Criação `FaceMatcher`: `findMatch` em `src/services/biometrics/processor.ts`
    - Threshold 0.6: Hardcoded em `src/routes/terminal.tsx` e `src/services/biometrics/processor.ts`.

## 2. Sincronização dos Perfis
- Adicionar botão "Atualizar Perfis" no `TerminalPage`.
- Implementar função `refreshProfiles` que busca dados via server function e atualiza o estado local.
- Adicionar polling passivo (ex: a cada 5 minutos) para garantir que o terminal não fique obsoleto por longos períodos.

## 3. Estado Visual do Terminal
- Adicionar indicadores no header do Terminal:
    - Quantidade de perfis carregados.
    - Timestamp da última sincronização bem-sucedida.

## 4. Diagnóstico do Match
- Refatorar `findMatch` em `src/services/biometrics/processor.ts` para retornar metadados estendidos (distância, melhor candidato, resultado bruto).
- Garantir que `unknown` seja tratado explicitamente com a distância capturada.

## 5. Log Técnico e Diferenciação de Erros
- Refatorar `logFacialAttempt` em `src/services/biometrics/recognition.functions.ts` para incluir campos de diagnóstico.
- Atualizar `handleFrame` em `src/routes/terminal.tsx` para mapear os estados: `MATCH`, `NO_MATCH` (não reconhecido), `NO_PROFILES` (lista vazia), `NO_FACE` (câmera), `UNKNOWN` (abaixo do threshold), `ERROR`.

## 6. Restrições e Segurança
- **Threshold:** Mantido em 0.6.
- **Modelos:** Inalterados.
- **Privacidade:** Sem armazenamento de imagens ou descriptors nos logs.
- **Congelamento:** `src/routes/index.tsx` (Landing Page) não será modificado.

## Detalhes Técnicos
- Utilizar `useServerFn` para as chamadas de backend.
- Manter o uso de `face-api.js` sem alterações de versão ou parâmetros de detecção.
- Otimizar o `FaceMatcher` para ser recriado apenas quando os perfis mudarem.
