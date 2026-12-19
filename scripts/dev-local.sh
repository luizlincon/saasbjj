#!/usr/bin/env bash
# Sobe um Supabase LOCAL (Postgres + Auth + API REST + gateway) em Docker, aplica as migrations do projeto
# e grava o .env para o `bun run dev`. Só para desenvolvimento: chaves e senhas são de mentira.
#
# Uso:   bash scripts/dev-local.sh            # sobe (ou reaproveita) e aplica o que faltar
#        bash scripts/dev-local.sh parar      # para os containers (os dados ficam)
#        bash scripts/dev-local.sh apagar     # remove containers e dados
# Variáveis opcionais: PREFIXO (padrão sb), PORTA_API (54321), PORTA_DB (54322), ARQUIVO_ENV (.env)
#
# Precisa de: Docker, bun (ou node) e psql NÃO é necessário (usa o do container).
set -euo pipefail

PREFIXO="${PREFIXO:-sb}"
PORTA_API="${PORTA_API:-54321}"
PORTA_DB="${PORTA_DB:-54322}"
ARQUIVO_ENV="${ARQUIVO_ENV:-.env}"
REDE="${PREFIXO}-rede"
JWT_SECRET="super-secret-jwt-token-with-at-least-32-characters-long"
IMG_DB="supabase/postgres:17.6.1.084"
IMG_AUTH="supabase/gotrue:v2.170.0"
IMG_REST="postgrest/postgrest:v14.1"
IMG_GW="nginx:alpine"
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
cd "$RAIZ"

acao="${1:-subir}"
if [ "$acao" = "parar" ]; then docker stop "$PREFIXO-gw" "$PREFIXO-rest" "$PREFIXO-auth" "$PREFIXO-db" 2>/dev/null || true; exit 0; fi
if [ "$acao" = "apagar" ]; then
  docker rm -f "$PREFIXO-gw" "$PREFIXO-rest" "$PREFIXO-auth" "$PREFIXO-db" 2>/dev/null || true
  docker network rm "$REDE" 2>/dev/null || true
  exit 0
fi

command -v docker >/dev/null || { echo "Docker não encontrado. Instale o Docker Desktop e tente de novo."; exit 1; }
docker info >/dev/null 2>&1 || { echo "O Docker não está rodando. Abra o Docker Desktop e tente de novo."; exit 1; }
if command -v bun >/dev/null; then JS=bun; elif command -v node >/dev/null; then JS=node; else echo "Precisa de bun ou node."; exit 1; fi

jwt() { # $1 = papel
  $JS -e '
const c=require("crypto");const b=o=>Buffer.from(JSON.stringify(o)).toString("base64url");
const h=b({alg:"HS256",typ:"JWT"}),p=b({role:process.argv[1],iss:"supabase-local",iat:1700000000,exp:2000000000});
console.log(h+"."+p+"."+c.createHmac("sha256",process.argv[2]).update(h+"."+p).digest("base64url"))' "$1" "$JWT_SECRET"
}

docker network create "$REDE" >/dev/null 2>&1 || true

existe() { docker ps -a --format '{{.Names}}' | grep -qx "$1"; }

if existe "$PREFIXO-db"; then
  docker start "$PREFIXO-db" >/dev/null
  PRIMEIRA_VEZ=0
else
  docker run -d --name "$PREFIXO-db" --network "$REDE" -p "127.0.0.1:$PORTA_DB:5432" \
    -e POSTGRES_PASSWORD=postgres -e JWT_SECRET="$JWT_SECRET" "$IMG_DB" >/dev/null
  PRIMEIRA_VEZ=1
fi
echo "Esperando o banco..."
for _ in $(seq 60); do docker exec "$PREFIXO-db" pg_isready -U postgres -h localhost >/dev/null 2>&1 && break; sleep 2; done
docker exec "$PREFIXO-db" psql -U supabase_admin -d postgres -h localhost -q -c \
  "alter role authenticator with password 'postgres'; alter role supabase_auth_admin with password 'postgres'; alter role postgres with password 'postgres';" >/dev/null

if existe "$PREFIXO-auth"; then docker start "$PREFIXO-auth" >/dev/null; else
  docker run -d --name "$PREFIXO-auth" --network "$REDE" \
    -e GOTRUE_API_HOST=0.0.0.0 -e GOTRUE_API_PORT=9999 -e API_EXTERNAL_URL="http://localhost:$PORTA_API" \
    -e GOTRUE_DB_DRIVER=postgres -e GOTRUE_DB_DATABASE_URL="postgres://supabase_auth_admin:postgres@$PREFIXO-db:5432/postgres" \
    -e GOTRUE_SITE_URL=http://localhost:8080 -e GOTRUE_JWT_SECRET="$JWT_SECRET" -e GOTRUE_JWT_EXP=3600 \
    -e GOTRUE_JWT_AUD=authenticated -e GOTRUE_JWT_DEFAULT_GROUP_NAME=authenticated \
    -e GOTRUE_DISABLE_SIGNUP=false -e GOTRUE_MAILER_AUTOCONFIRM=true -e GOTRUE_EXTERNAL_EMAIL_ENABLED=true \
    "$IMG_AUTH" >/dev/null
fi
echo "Esperando o Auth criar o schema..."
for _ in $(seq 60); do
  n=$(docker exec "$PREFIXO-db" psql -U supabase_admin -d postgres -h localhost -tAc "select count(*) from information_schema.tables where table_schema='auth' and table_name='users'" 2>/dev/null || echo 0)
  [ "$n" = "1" ] && break; sleep 2
done
sleep 5 # o Auth ainda termina as migrations dele

# Migrations do projeto (uma por vez, sem transação única: algumas criam e usam valor de enum no mesmo arquivo).
if [ "$PRIMEIRA_VEZ" = "1" ]; then
  echo "Aplicando as migrations..."
  for f in $(ls supabase/migrations/*.sql | sort); do
    usuario=postgres
    case "$f" in *menor_privilegio*) usuario=supabase_admin;; esac # mexe em privilégios padrão do supabase_admin
    if ! docker exec -i "$PREFIXO-db" psql -U "$usuario" -d postgres -h localhost -v ON_ERROR_STOP=1 -q < "$f" >/dev/null 2>"/tmp/${PREFIXO}-migration-erro.txt"; then
      echo "FALHOU: $f"; cat "/tmp/${PREFIXO}-migration-erro.txt"; exit 1
    fi
  done
fi

if existe "$PREFIXO-rest"; then docker start "$PREFIXO-rest" >/dev/null; else
  docker run -d --name "$PREFIXO-rest" --network "$REDE" \
    -e PGRST_DB_URI="postgres://authenticator:postgres@$PREFIXO-db:5432/postgres" -e PGRST_DB_SCHEMAS=public,graphql_public \
    -e PGRST_DB_ANON_ROLE=anon -e PGRST_JWT_SECRET="$JWT_SECRET" -e PGRST_DB_USE_LEGACY_GUCS=false "$IMG_REST" >/dev/null
fi

CONF="$(mktemp -d)/default.conf"
cat > "$CONF" <<EOF
server {
  listen 80;
  client_max_body_size 20m;
  add_header Access-Control-Allow-Origin "*" always;
  add_header Access-Control-Allow-Headers "authorization, apikey, content-type, x-client-info, x-supabase-api-version, accept-profile, content-profile, prefer, range" always;
  add_header Access-Control-Allow-Methods "GET, POST, PUT, PATCH, DELETE, OPTIONS" always;
  if (\$request_method = OPTIONS) { return 204; }
  location /auth/v1/ { proxy_pass http://$PREFIXO-auth:9999/; proxy_set_header Host \$host; proxy_hide_header Access-Control-Allow-Origin; }
  location /rest/v1/ { proxy_pass http://$PREFIXO-rest:3000/; proxy_set_header Host \$host; proxy_hide_header Access-Control-Allow-Origin; }
}
EOF
docker rm -f "$PREFIXO-gw" >/dev/null 2>&1 || true
docker run -d --name "$PREFIXO-gw" --network "$REDE" -p "127.0.0.1:$PORTA_API:80" -v "$CONF:/etc/nginx/conf.d/default.conf:ro" "$IMG_GW" >/dev/null

ANON="$(jwt anon)"; SVC="$(jwt service_role)"
cat > "$ARQUIVO_ENV" <<EOF
SUPABASE_URL=http://127.0.0.1:$PORTA_API
SUPABASE_PUBLISHABLE_KEY=$ANON
SUPABASE_SERVICE_ROLE_KEY=$SVC
VITE_SUPABASE_URL=http://127.0.0.1:$PORTA_API
VITE_SUPABASE_PUBLISHABLE_KEY=$ANON
EOF

sleep 4
if curl -fsS "http://127.0.0.1:$PORTA_API/rest/v1/academias?select=slug" -H "apikey: $ANON" -H "Authorization: Bearer $SVC" >/dev/null; then
  echo "Pronto. Supabase local em http://127.0.0.1:$PORTA_API ($ARQUIVO_ENV gravado)."
  echo "Agora rode:  bun install && bun run dev   (http://localhost:8080)"
else
  echo "Os containers subiram, mas a API ainda não respondeu. Espere alguns segundos e rode de novo."
  exit 1
fi
