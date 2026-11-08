// Roteador local que imita o Caddy do VPS para o banco de TESTES: /auth/v1 -> GoTrue, /rest/v1 -> PostgREST.
// Uso: ssh -N -L 9998:127.0.0.1:9998 -L 3001:127.0.0.1:3001 portal@VPS  e depois  node scripts/bots/proxy-teste.mjs
import http from "node:http";
const ROTAS = [["/auth/v1", 9998], ["/rest/v1", 3001]];
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS", "access-control-expose-headers": "*" };
http.createServer((req, res) => {
  // Em producao tudo e do mesmo dominio (sem CORS); nos testes o site local fala com outra porta, entao liberamos aqui.
  if (req.method === "OPTIONS") { res.writeHead(204, CORS); return res.end(); }
  const r = ROTAS.find(([p]) => req.url.startsWith(p));
  if (!r) { res.writeHead(404); return res.end("sem rota"); }
  const caminho = req.url.slice(r[0].length) || "/";
  const up = http.request({ host: "127.0.0.1", port: r[1], path: caminho, method: req.method, headers: req.headers }, (u) => {
    res.writeHead(u.statusCode, { ...u.headers, ...CORS }); u.pipe(res);
  });
  up.on("error", (e) => { res.writeHead(502); res.end(String(e)); });
  req.pipe(up);
}).listen(54321, "127.0.0.1", () => console.log("proxy de teste em http://127.0.0.1:54321"));
