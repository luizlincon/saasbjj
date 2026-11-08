// Asaas SIMULADO para os testes (nunca usado em producao). Imita so o que o portal chama:
//  /customers, /payments (+ /pixQrCode, DELETE, /receiveInCash), /subscriptions.
// Uso: node scripts/bots/asaas-falso.mjs   (porta 54400) ; o portal aponta com ASAAS_API_URL=http://127.0.0.1:54400
import http from "node:http";
const clientes = new Map(); const pagamentos = new Map();
let n = 1000;
const id = (p) => `${p}_${(++n).toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const json = (res, st, corpo) => { res.writeHead(st, { "content-type": "application/json" }); res.end(JSON.stringify(corpo)); };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
http.createServer((req, res) => {
  let corpo = ""; req.on("data", (c) => (corpo += c));
  req.on("end", () => {
    const u = new URL(req.url, "http://x"); const p = u.pathname; const dados = corpo ? JSON.parse(corpo) : {};
    if (!req.headers["access_token"]) return json(res, 401, { errors: [{ description: "sem access_token" }] });
    if (p === "/customers" && req.method === "GET") {
      const cpf = u.searchParams.get("cpfCnpj"); const c = [...clientes.values()].filter((x) => x.cpfCnpj === cpf);
      return json(res, 200, { data: c });
    }
    if (p === "/customers" && req.method === "POST") { const c = { id: id("cus"), ...dados }; clientes.set(c.id, c); return json(res, 200, c); }
    if (p === "/payments" && req.method === "POST") {
      if (!clientes.has(dados.customer)) return json(res, 400, { errors: [{ description: "cliente invalido" }] });
      const pg = { id: id("pay"), status: "PENDING", ...dados, invoiceUrl: `http://127.0.0.1:54400/fatura/${n}` };
      pagamentos.set(pg.id, pg); return json(res, 200, pg);
    }
    let m;
    if ((m = p.match(/^\/payments\/([^/]+)\/pixQrCode$/))) {
      if (!pagamentos.has(m[1])) return json(res, 404, {}); return json(res, 200, { encodedImage: PNG, payload: `00020126FAKE${m[1]}`, expirationDate: "2099-01-01 00:00:00" });
    }
    if ((m = p.match(/^\/payments\/([^/]+)\/receiveInCash$/)) && req.method === "POST") {
      const pg = pagamentos.get(m[1]); if (!pg) return json(res, 404, {}); pg.status = "RECEIVED_IN_CASH"; return json(res, 200, pg);
    }
    if ((m = p.match(/^\/payments\/([^/]+)$/))) {
      const pg = pagamentos.get(m[1]); if (!pg) return json(res, 404, {});
      if (req.method === "DELETE") { pagamentos.delete(m[1]); return json(res, 200, { deleted: true, id: m[1] }); }
      return json(res, 200, pg);
    }
    if (p === "/subscriptions" && req.method === "POST") return json(res, 200, { id: id("sub"), ...dados });
    if (p === "/_estado") return json(res, 200, { clientes: clientes.size, pagamentos: [...pagamentos.values()] });
    json(res, 404, { errors: [{ description: `rota simulada inexistente: ${req.method} ${p}` }] });
  });
}).listen(54400, "127.0.0.1", () => console.log("Asaas SIMULADO em http://127.0.0.1:54400"));
