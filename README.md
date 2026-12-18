# FlowFight Academy

Sistema de gestão para academias de lutas, vendido como SaaS: cada academia tem a própria conta, dados isolados e
cobrança de mensalidades pela própria conta no Asaas.

- **Matrículas e alunos**: cadastro, responsáveis, planos, contratos e cupons.
- **Cobrança**: Pix, boleto, cartão e Pix Automático (Asaas), com régua de avisos por WhatsApp e e-mail.
- **Presença**: reconhecimento facial na recepção e check-in por geolocalização.
- **Graduação**: ciclos de graus por faixa, avaliação e histórico.
- **Loja, afiliados e quest** (gamificação dos alunos).
- **SaaS**: criação de academia com teste grátis de 14 dias, planos por número de alunos, cobrança pelo Asaas da plataforma,
  modo somente leitura para conta suspensa e painel `/saas` para o dono da plataforma.

## Começar

```bash
bun install
bun run dev        # http://localhost:8080
bun run test       # vitest
bun x tsc --noEmit # tipos
bun run build
```

Guia técnico: [CLAUDE.md](CLAUDE.md). Desenho do SaaS: `docs/superpowers/specs/2026-12-18-saas-multi-academia-design.md`.
Variáveis da cobrança do SaaS: `deploy/env.saas.exemplo`.

## Pilha

TanStack Start (React 19, SSR), Supabase (RLS por academia), Tailwind v4, Asaas, serviço de reconhecimento facial (`facial-vps`).
