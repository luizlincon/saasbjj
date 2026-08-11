# Plano: Camada 2C-2 — Terminal da Recepção + Câmera

Implementação do terminal de presença com acesso à câmera, estados de conexão e controle administrativo, preparando a infraestrutura para futura identificação facial.

## User Review Required

> [!IMPORTANT]
> A implementação da câmera requer o uso da API `navigator.mediaDevices.getUserMedia` no navegador. Durante o desenvolvimento e preview, você precisará conceder permissão de câmera no navegador quando solicitado.

- **Fluxo de Acesso:** Somente administradores e professores podem abrir o terminal. Alunos serão redirecionados.
- **Privacidade:** Nenhuma imagem ou vídeo será armazenado permanentemente nesta etapa.

## Technical Details

### 1. Rotas e Permissões
- Criar a rota `/terminal` (mapeada para `src/routes/_authenticated/_staff.terminal.tsx` ou nova rota protegida).
- Garantir que o `beforeLoad` verifique os papéis `admin_master`, `admin` ou `teacher` com flag de autorização (se aplicável).

### 2. Componente de Terminal (`TerminalCamera.tsx`)
- Implementar gerenciamento de `MediaStream` com hooks React (`useEffect` para cleanup).
- Estados de UI: `initializing`, `waiting`, `denied`, `unavailable`, `busy`, `error`.
- Seletor de dispositivo (troca de câmera) caso múltiplas fontes sejam detectadas.

### 3. Interface Visual
- Tema escuro conforme solicitado (#0D0D0F).
- Preview da câmera centralizado com guia visual (overlay).
- Indicadores de status da câmera em tempo real.

### 4. Segurança e Performance
- Garantir que as tracks da câmera sejam desligadas (`stream.getTracks().forEach(t => t.stop())`) ao desmontar o componente.
- Estruturar a captura de frames em memória (off-screen canvas ou similar) sem persistência em disco/localStorage.

## Propostas de Arquitetura

```text
src/
  components/
    biometrics/
      TerminalCamera.tsx      <- Componente principal da câmera
      CameraControls.tsx      <- Seleção de dispositivo e status
      FaceGuide.tsx           <- Overlay visual
  routes/
    _authenticated/
      _staff.terminal.tsx     <- Rota do terminal (atualizada)
```
