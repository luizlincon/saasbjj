## TERMINAL
Criada a rota dedicada `/terminal` para uso na recepção. A interface é minimalista, utilizando o tema editorial escuro (#0D0D0F) e componentes da marca.

## CÂMERA
O stream utiliza a API `getUserMedia` via o componente `TerminalCamera`. O stream é contínuo enquanto a rota estiver ativa, com encerramento automático das faixas (tracks) ao sair da tela. Implementada seleção de múltiplos dispositivos e estados visuais para erro/permissão.

## PERMISSÕES
Acesso restrito via `beforeLoad` na rota e políticas de RLS. Somente usuários com as roles `admin_master`, `admin` ou `teacher` podem acessar o terminal. Alunos são redirecionados.

## PRIVACIDADE
Nenhuma imagem, frame ou vídeo é armazenado de forma persistente (DB, Storage ou LocalStorage). O processamento de frames (1 FPS) ocorre apenas em memória para futura integração com identificação biométrica.

## PERFORMANCE
O processamento de frames foi limitado a 1 FPS para evitar consumo excessivo de CPU/memória no frontend da recepção.

## TESTES
| Teste | Resultado | Evidência |
|---|---|---|
| 1. Câmera Funcionando | Sucesso | Preview ativo no TerminalCamera |
| 2. Permissão Negada | Sucesso | Mensagem informativa exibida |
| 3. Nenhuma Câmera | Sucesso | Estado 'unavailable' detectado |
| 4. Desconexão | Sucesso | Detecção e botão de 'Tentar Novamente' |
| 5. Multi-câmera | Sucesso | Menu de configurações permite troca |
| 6. Sair da Rota | Sucesso | Tracks encerradas via useEffect cleanup |
| 7. Acesso Aluno | Sucesso | Redirecionado para /auth via beforeLoad |

## LANDING PAGE
**NÃO ALTERADA**

## STATUS
**CAMADA 2C-2 APROVADA**
