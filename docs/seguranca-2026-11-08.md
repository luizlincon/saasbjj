# Varredura de segurança — 08/11/2026

Feito e aplicado em produção (migrations `20261110140000`, `20261110150000`, `20261110170000`; `deploy/Caddyfile`; código).

- **Banco:** visão do cadastro facial fechada (vazava para visitante); aluno não altera situação/faixa/observações/Asaas no próprio
  cadastro (gatilho `proteger_colunas_do_proprio_cadastro`); modelos de WhatsApp só para equipe; funções administrativas e de gatilho
  fechadas; visitante sem escrita em nenhuma tabela e leitura só do que as páginas públicas usam; recursão em `people` corrigida.
- **Login:** criação de conta pública desligada (`GOTRUE_DISABLE_SIGNUP=true` em `/opt/supabase/docker-compose.yml`); contas só pela academia.
- **Aplicação:** token do webhook do Asaas comparado em tempo constante; matrícula pública com limite por IP/CPF e tamanhos máximos;
  log de WhatsApp exige login e papel; rota que expunha a configuração removida; dependências atualizadas (23 vulnerabilidades).
- **Servidor:** SSH só por chave, root só por chave, 3 tentativas (`/etc/ssh/sshd_config.d/00-endurecimento.conf`); cabeçalhos HTTP
  (HSTS, X-Frame-Options, Permissions-Policy, COOP, CSP de proteção) no Caddy.

## Pendente / decisões
- **CSP completa** está em modo de observação (`Content-Security-Policy-Report-Only`). Depois de alguns dias de uso (terminal, cadastro
  facial, check-in) sem aviso no console, trocar o nome do cabeçalho para `Content-Security-Policy` e juntar com a linha de proteção.
- **Backup** é só local (`/var/backups/progressive`, 14 dias, sem criptografia, inclui os rostos). Copiar para fora do servidor, criptografado.
- **`identify_person`** (matrícula) deixa o visitante perguntar se um CPF existe (devolve só um código). Para fechar: passar pelo servidor, com limite.
- **Imagem do Supabase Auth** está na v2.176.1; atualizar quando houver janela.
- `.claude/chaves-teste.env` (local, fora do git) tem chaves de uma instância de teste: apagar quando não precisar mais.
