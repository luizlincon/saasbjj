// Bot: roda o gerador REAL de mensalidades contra o banco de TESTES e o Asaas SIMULADO.
// Uso: bun run scripts/bots/mensalidades.ts  (precisa do tunel, proxy e asaas-falso no ar; ver .claude/dev-teste.mjs)
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

const chaves = Object.fromEntries(readFileSync(".claude/chaves-teste.env", "utf8").trim().split(/\r?\n/).map((l) => l.split(/=(.*)/s).slice(0, 2)));
process.env["ASAAS_API_KEY"] = "teste";
process.env["ASAAS_API_URL"] = "http://127.0.0.1:54400";
const { gerarMensalidades } = await import("../../src/services/mensalidades/gerar.server");
const { AsaasClient } = await import("../../src/lib/payments/asaas.server");
const supabase = createClient("http://127.0.0.1:54321", chaves["SERVICE_ROLE_KEY"]!, { auth: { persistSession: false } });

const em = (iso: string) => new Date(`${iso}T15:00:00Z`);
const rodar = (iso: string) => gerarMensalidades({ supabase, asaas: AsaasClient, agora: em(iso) });
const contar = async () => (await supabase.from("charges").select("due_date,status,asaas_payment_id,pix_qr_code,amount,description,origin").order("due_date")).data ?? [];
let falhou = 0;
const ok = (c: boolean, m: string) => { console.log(c ? "  ok  " : "  FALHOU", m); if (!c) falhou++; };

console.log("1) 07/11: proxima (10/12) esta a 33 dias -> nao gera");
let r = await rodar("2026-11-07"); ok(r.geradas === 0 && r.puladas === 1, JSON.stringify(r));

console.log("2) 02/12: faltam 8 dias -> gera a de 10/12 com QR PIX");
r = await rodar("2026-12-02"); ok(r.geradas === 1 && r.falhas.length === 0, JSON.stringify(r));
let cs = await contar(); const nova = cs.find((c) => c.due_date === "2026-12-10");
ok(!!nova && nova.status === "pendente" && Number(nova.amount) === 130 && !!nova.pix_qr_code && !!nova.asaas_payment_id && nova.origin === "recorrente", JSON.stringify(nova));
ok(nova?.description === "Mensalidade 12/2026 - Checkmat Guerreiro 2x", `descricao: ${nova?.description}`);

console.log("3) repetir no mesmo dia -> idempotente (nao duplica)");
r = await rodar("2026-12-02"); ok(r.geradas === 0, JSON.stringify(r)); cs = await contar(); ok(cs.length === 2, `cobrancas: ${cs.length}`);

console.log("4) 02/01/2027, dois ciclos AO MESMO TEMPO -> exatamente 1 gerada");
const [a, b] = await Promise.all([rodar("2027-01-02"), rodar("2027-01-02")]);
ok(a.geradas + b.geradas === 1, `${JSON.stringify(a)} | ${JSON.stringify(b)}`);
cs = await contar(); ok(cs.filter((c) => c.due_date === "2027-01-10").length === 1, `cobrancas em 10/01: ${cs.filter((c) => c.due_date === "2027-01-10").length}`);
const est = await (await fetch("http://127.0.0.1:54400/_estado", { headers: { access_token: "x" } })).json() as { pagamentos: unknown[] };
ok(est.pagamentos.length === cs.length, `pagamentos no Asaas (${est.pagamentos.length}) = cobrancas no banco (${cs.length}) -> sem orfa`);

console.log("5) 01/03/2027: o vencimento de 10/02 ja passou -> nao gera sozinho, avisa");
r = await rodar("2027-03-01"); ok(r.geradas === 0 && r.atrasadas.length === 1, JSON.stringify(r));

console.log(falhou ? `\n${falhou} verificacao(oes) FALHARAM` : "\ntodas as verificacoes passaram");
process.exit(falhou ? 1 : 0);
