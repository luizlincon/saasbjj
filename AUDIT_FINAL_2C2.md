# RELATÓRIO DE AUDITORIA TÉCNICA — CAMADA 2C-2

## 1. ARQUITETURA
O terminal foi implementado na rota de raiz `/terminal`. Utiliza o TanStack Router com proteção `beforeLoad` que consome diretamente o cliente Supabase do contexto. A navegação interna é feita via botões minimalistas, mantendo o foco na recepção.

## 2. CÂMERA (getUserMedia)
- **Implementação:** Arquivo `src/components/biometrics/TerminalCamera.tsx`.
- **Configuração:** 
  ```typescript
  video: deviceId ? { deviceId: { exact: deviceId } } : true,
  audio: false
  ```
- **Tratamento de Erros:** Captura `NotAllowedError`, `NotFoundError` e `NotReadableError`, exibindo mensagens amigáveis no overlay.
- **Encerramento:** O cleanup do `useEffect` chama `track.stop()` em todas as faixas do stream.

## 3. FRAMES
- **Processamento:** Ocorre via `setInterval` no `TerminalCamera.tsx` a cada 1000ms (1 FPS).
- **Destino:** O frame é desenhado em um canvas oculto e passado para a prop `onFrame`.
- **Descarte:** Não há armazenamento em banco, storage, local ou logs. O frame é volátil e processado apenas em memória.

## 4. REDE & STORAGE
- **Network:** Nenhuma requisição de upload de imagem detectada no terminal.
- **Storage:** Nenhuma referência a `supabase.storage.upload` ou APIs externas de imagem na rota do terminal.

## 5. LOGS
- **Console:** Apenas logs de erro de hardware são exibidos para facilitar o suporte. Nenhuma imagem ou Base64 é logada no console.

## 6. SEGURANÇA (Acesso)
- **Não Autenticado:** Redirecionado para `/auth`.
- **Alunos:** Redirecionados para `/auth` (conforme política de acesso).
- **Staff (Teacher/Admin/Master):** Acesso permitido e verificado via RPC/Query no `beforeLoad`.

## 7. PERFORMANCE
- **CPU/Memória:** Controlado por 1 FPS. Não há acúmulo de frames (o canvas é reaproveitado).

## 8. LANDING PAGE
- **Estado:** Totalmente preservada. A rota `/` permanece estritamente comercial sem vestígios da implementação técnica do terminal.

## 9. FALHAS / RISCOS
- **Correção Realizada:** O contexto do roteador não estava injetando o `supabase`, causando erro no `beforeLoad`. Isso foi corrigido no `src/router.tsx` e `src/routes/__root.tsx`.
- **Risco:** BAIXO (A infraestrutura está pronta para a camada 2C-3).

## DECISÃO
**CAMADA 2C-2 APROVADA**
