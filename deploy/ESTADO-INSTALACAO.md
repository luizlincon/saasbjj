# Estado da instalacao FlowFight gestao (2026-12-24/25)

## Pronto
- Dominio: app.flowfight.com.br -> 2.25.100.128 (DNS A, TTL 14400). www/campeonato intocados.
- Banco novo: Supabase org FlowFight (conta tonsorgo@gmail.com), projeto flowfight-gestao,
  sa-east-1, ref labywqxosspvcwfhsdtg, Healthy. 129 migrations aplicadas via integracao
  GitHub (branch landing-saas), 114 tabelas, academias=1 (seed).
- VPS srv2306349 (compartilhada com Recepcao IA): /opt/flowfight/app clonado (landing-saas),
  /opt/flowfight/.env 600 com 7 linhas. Publishable preenchida.
  SUPABASE_SERVICE_ROLE_KEY ainda e PLACEHOLDER (secret nao colada).
- Script deploy/install-flowfight-vps.sh auditado (antibug/anti-hack) e corrigido:
  build com teto de memoria, rollback completo do Caddy, bloco gerenciado, bind so docker0:3100.

## Falta (continuar no computador)
1. Colar a Secret key (sb_secret_...) do flowfight-gestao no terminal da VPS:
   prompt sem eco substituindo o placeholder em /opt/flowfight/.env, ou editar o .env (600).
   NUNCA colar a secret em chat/git.
2. Rodar: bash /opt/flowfight/app/deploy/install-flowfight-vps.sh
   Esperado: baseline recepcao OK, portal responde, Caddy reload sem restart,
   app.flowfight.com.br HTTPS OK, recepcao depois OK, INSTALACAO OK.
3. Testar de fora: cadastro de academia (trial), login, marca por academia.
4. Auth Supabase: Site URL https://app.flowfight.com.br + redirect URLs.
5. Asaas plataforma: SAAS_ASAAS_API_KEY + SAAS_ASAAS_WEBHOOK_TOKEN no .env + webhook no painel.
   Sem token, rota de webhook fica fechada (503) por desenho.
6. Piloto acompanhado com as 2 academias de confianca.

## Avisos
- Plano Free Supabase: sem backup, risco de pausa por inatividade.
- VPS srv2306349 expira 2027-01-24 (renovacao R$ 87,99/mes): decidir renovar/migrar.
- Repo saasbjj ainda PUBLICO: tornar privado + varrer historico antes de vender fora do circulo.
- Projeto antigo flowfight-saas (org Desafio Testes) ficou de lado, sem as 5 migrations novas.
