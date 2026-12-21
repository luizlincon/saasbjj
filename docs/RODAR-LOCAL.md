# Rodar o FlowFight Academy localmente (qualquer PC)

Requisitos: Git, [bun](https://bun.sh), Node 22+.

```bash
git clone https://github.com/luizlincon/saasbjj.git
cd saasbjj
git checkout landing-saas
bun install
cp deploy/env.local.exemplo .env.local   # preencha com as chaves do SEU projeto Supabase
```

Rodar (carrega o `.env.local` no ambiente e sobe em http://localhost:8090):

```bash
set -a; . ./.env.local; set +a; bun run dev -- --port 8090
```

No PowerShell:

```powershell
Get-Content .env.local | Where-Object { $_ -match '^[A-Z_]+=' } | ForEach-Object { $k,$v = $_ -split '=',2; Set-Item "env:$k" $v }
bun run dev -- --port 8090
```

## Pontos de atencao

- **Cada PC precisa do proprio `.env.local`.** Ele e ignorado pelo Git de proposito; chaves e senhas nunca vao para o repositorio. Copie entre PCs por um gerenciador de senhas, nao por chat ou e-mail.
- **Mesmo banco nos dois PCs = mesmos dados.** Use o mesmo projeto Supabase de teste (`flowfight-saas`) para ver as mesmas contas; nunca aponte para o projeto de producao de outro sistema.
- As migrations ja estao aplicadas no projeto de teste. Para um projeto novo, aplique `supabase/migrations/*` em ordem com `psql` **sem `-1`** (uma transacao so quebra os `ALTER TYPE ... ADD VALUE`).
- Sem a `service_role` o app abre a landing, mas login e painel falham.
- Conferir antes de enviar codigo: `bun x tsc --noEmit`, `bun run test`, `bun run build`.
