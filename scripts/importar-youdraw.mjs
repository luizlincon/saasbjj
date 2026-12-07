// Importa para a +Progressive Shop os produtos da YouDraw cujo nome começa com os prefixos informados.
// Roda NA VPS (lê ~/portal/.env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, YOUDRAW_API_KEY). Nada de segredo sai daqui.
//
//   node importar-youdraw.mjs "Progressive KIDS new" "Progressive P Logo nova"            # simulação (não grava nada)
//   node importar-youdraw.mjs --aplicar "Progressive KIDS new" "Progressive P Logo nova"  # grava
//
// Regras: cada produto da loja = UMA cor de UM modelo; `estampa` = nome da arte (prefixo), `modelo` = peça base.
// Preço = custo + 20% (arredondado para cima, terminado em ,90) e preço original (riscado) = 2x o custo (idem). A chave de ofertas
// do /loja-admin liga/desliga essa promoção. Idempotente: slug que já existe é pulado.
// Fotos: mockups PNG da YouDraw viram JPEG (fundo branco, até 1000 px) em loja_imagens.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { PNG } = require("pngjs");
const jpeg = require("jpeg-js");

const MARGEM_PROMO = 1.2;
const MARGEM_ORIGINAL = 2;
const MAX_FOTOS = 4;
const LADO = 1000;
const ORDEM_TAMANHOS = ["PP", "P", "M", "G", "GG", "G1", "G2", "G3", "G4", "G5", "G6", "G7", "XG", "XGG"];

const args = process.argv.slice(2);
const aplicar = args.includes("--aplicar");
// --fotos: em vez de pular o produto que já existe, REFAZ as fotos dele com as da YouDraw (ex.: ganhou a estampa das costas).
// --modelo=Nome: só os produtos desse modelo base (ex.: --modelo="Moletom Canguru Premium 3 Cabos").
const atualizarFotos = args.includes("--fotos");
const soModelo = (args.find((a) => a.startsWith("--modelo=")) ?? "").slice("--modelo=".length).replace(/^["']|["']$/g, "");
const prefixos = args.filter((a) => !a.startsWith("--"));
if (prefixos.length === 0) throw new Error("Informe ao menos um prefixo de estampa.");

function lerEnv() {
  const env = {};
  for (const l of readFileSync(`${homedir()}/portal/.env`, "utf8").split("\n")) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(l.trim());
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return env;
}
const env = lerEnv();
for (const k of ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "YOUDRAW_API_KEY"]) if (!env[k]) throw new Error(`Falta ${k} no .env`);
const SB = env.SUPABASE_URL.replace(/\/+$/, "") + "/rest/v1";
const sbH = { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" };
const YD = (env.YOUDRAW_API_URL || "https://api.youdraw.com.br/api/v1").replace(/\/+$/, "");

async function yd(caminho) {
  const r = await fetch(YD + caminho, { headers: { Authorization: `Bearer ${env.YOUDRAW_API_KEY}`, Accept: "application/json" } });
  if (!r.ok) throw new Error(`YouDraw ${caminho}: ${r.status}`);
  const j = await r.json();
  return j.data ?? j;
}
async function sb(metodo, caminho, corpo, extra = {}) {
  const r = await fetch(SB + caminho, { method: metodo, headers: { ...sbH, ...extra }, body: corpo === undefined ? undefined : JSON.stringify(corpo) });
  const t = await r.text();
  if (!r.ok) throw Object.assign(new Error(`Supabase ${metodo} ${caminho.split("?")[0]}: ${r.status} ${t.slice(0, 300)}`), { status: r.status, corpo: t });
  return t ? JSON.parse(t) : null;
}

const slugificar = (t) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** Custo x margem, para cima, terminando em ,90 (57,06 x 1,2 -> 68,90; x 2 -> 114,90). */
const precoDeVenda = (custo, margem) => Math.round((Math.ceil(custo * margem) - 0.1) * 100) / 100;
const ehMoletom = (m) => /moletom/i.test(m);

/** Texto para o cliente: só frases que não falam de impressão/DTF/"base" (a YouDraw não aparece para o cliente). */
function descricaoLimpa(d) {
  if (!d) return null;
  const frases = String(d).split(/(?<=[.!?])\s+/).filter((f) => !/dtf|base pronta|estampa em|impress|youdraw/i.test(f));
  const t = frases.join(" ").trim();
  return t.length >= 3 ? t.slice(0, 2000) : null;
}

// ---- imagens: PNG -> JPEG branco, até LADO px
function paraJpeg(bufPng) {
  const png = PNG.sync.read(bufPng);
  const { width: w, height: h, data } = png;
  const k = Math.min(1, LADO / Math.max(w, h));
  const W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor((y * h) / H), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * h) / H));
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor((x * w) / W), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * w) / W));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) {
        const i = (yy * w + xx) * 4, a = data[i + 3] / 255;
        r += data[i] * a + 255 * (1 - a); g += data[i + 1] * a + 255 * (1 - a); b += data[i + 2] * a + 255 * (1 - a); n++;
      }
      const o = (y * W + x) * 4;
      out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255;
    }
  }
  return jpeg.encode({ data: out, width: W, height: H }, 82).data;
}
async function fotoJpeg(url) {
  if (!/^https:\/\/cdn\.youdraw\.com\.br\//.test(url)) throw new Error("URL de imagem inesperada");
  const r = await fetch(url);
  if (!r.ok) throw new Error(`imagem ${r.status}`);
  const buf = Buffer.from(await r.arrayBuffer());
  const dataUrl = "data:image/jpeg;base64," + paraJpeg(buf).toString("base64");
  if (dataUrl.length > 850_000) throw new Error("imagem grande demais depois de reduzida");
  return dataUrl;
}

// ---- 1. Confere a migration (sem a coluna `modelo` a vitrine não sabe agrupar modelos)
try { await sb("GET", "/loja_produtos?select=modelo&limit=1"); } catch (e) {
  if (!aplicar && e.status === 400) console.warn("AVISO: coluna `modelo` ainda não existe (simulação segue; para gravar, aplique a migration).");
  else if (e.status === 400 && /modelo/.test(e.corpo ?? "")) { console.error("ABORTADO: aplique a migration 20261206110000_loja_modelo.sql no Supabase antes."); process.exit(2); }
  else throw e;
}

// ---- 2. Lista produtos da YouDraw
const lista = await yd("/products?per_page=100");
const alvo = lista.filter((p) => p.status === "Ativo" && prefixos.some((x) => p.name === x || p.name.startsWith(x + " - ")));
console.log(`YouDraw: ${lista.length} produtos; ${alvo.length} dos prefixos informados.`);

const existentes = new Map((await sb("GET", "/loja_produtos?select=id,slug&limit=5000")).map((r) => [r.slug, r.id]));
const slugsNovos = new Set();
let criados = 0, pulados = 0, falhas = 0, fotosAtualizadas = 0;
const estampaRank = new Map(prefixos.map((p, i) => [p, i]));

const planos = [];
for (const p of alvo) {
  const prefixo = prefixos.find((x) => p.name === x || p.name.startsWith(x + " - "));
  const det = await yd(`/products/${encodeURIComponent(p.id)}`);
  const modelo = det.base_product || p.base_product || "Peça";
  if (soModelo && modelo !== soModelo) continue;
  const porCor = new Map();
  for (const v of det.variants ?? []) {
    if (!v.sku || !v.color?.name || !v.size) continue;
    const c = porCor.get(v.color.name) ?? { cor: v.color.name, hex: /^#[0-9a-fA-F]{6}$/.test(v.color.hex ?? "") ? v.color.hex : null, skus: {}, custo: 0, imagens: v.images ?? [] };
    c.skus[v.size] = v.sku;
    c.custo = Math.max(c.custo, (v.production_cost?.amount_cents ?? 0) / 100);
    if (!c.imagens.length && v.images?.length) c.imagens = v.images;
    porCor.set(v.color.name, c);
  }
  const cores = [...porCor.values()].sort((a, b) => (/^preto$/i.test(b.cor) ? 1 : 0) - (/^preto$/i.test(a.cor) ? 1 : 0) || (/^branco$/i.test(b.cor) ? 1 : 0) - (/^branco$/i.test(a.cor) ? 1 : 0));
  const custoMin = Math.min(...cores.map((c) => c.custo));
  planos.push({ prefixo, modelo, det, cores, custoMin, descricao: descricaoLimpa(det.description) });
}
// Ordem: estampas na ordem dos prefixos; dentro, camisetas antes de moletons e do mais barato ao mais caro.
planos.sort((a, b) => estampaRank.get(a.prefixo) - estampaRank.get(b.prefixo) || Number(ehMoletom(a.modelo)) - Number(ehMoletom(b.modelo)) || a.custoMin - b.custoMin);

const rankModelo = new Map();
for (const pl of planos) {
  const r = rankModelo.get(pl.prefixo) ?? 0;
  pl.rank = r;
  rankModelo.set(pl.prefixo, r + 1);
}

for (const pl of planos) {
  const categoria = /kids/i.test(pl.prefixo) ? "Kids" : ehMoletom(pl.modelo) ? "Moletons" : "Camisetas";
  console.log(`\n== ${pl.prefixo} · ${pl.modelo} (${pl.cores.length} cores) -> ${categoria}`);
  for (let ci = 0; ci < pl.cores.length; ci++) {
    const c = pl.cores[ci];
    const tamanhos = Object.keys(c.skus).sort((a, b) => (ORDEM_TAMANHOS.indexOf(a) + 1 || 99) - (ORDEM_TAMANHOS.indexOf(b) + 1 || 99));
    const nome = `${pl.prefixo} - ${pl.modelo} - ${c.cor}`.slice(0, 120);
    const base = slugificar(`${pl.prefixo.replace(/^progressive\s*/i, "")}-${pl.modelo}-${c.cor}`).slice(0, 60).replace(/-+$/, "") || "produto";
    // Idempotente: slug que já existe na loja é PULADO (antes o laço abaixo o renomeava para "-2" e duplicava tudo).
    if (existentes.has(base)) {
      if (!atualizarFotos) { pulados++; continue; }
      console.log(`  ${base} | refazer fotos (${Math.min(c.imagens.length, MAX_FOTOS)})`);
      if (!aplicar || c.imagens.length === 0) continue;
      try {
        // Baixa e converte TUDO antes de apagar: se uma foto falhar, as antigas ficam como estão.
        const novas = [];
        for (const url of c.imagens.slice(0, MAX_FOTOS)) novas.push(await fotoJpeg(url));
        const id = existentes.get(base);
        await sb("DELETE", `/loja_imagens?produto_id=eq.${id}`);
        let o = 0;
        for (const dados of novas) await sb("POST", "/loja_imagens", { produto_id: id, ordem: o++, dados });
        fotosAtualizadas++;
      } catch (e) { falhas++; console.error(`  FALHOU fotos ${base}: ${e.message}`); }
      continue;
    }
    let slug = base, n = 2;
    while (slugsNovos.has(slug)) slug = `${base.slice(0, 56)}-${n++}`;
    const preco = precoDeVenda(c.custo, MARGEM_PROMO);
    const precoOriginal = precoDeVenda(c.custo, MARGEM_ORIGINAL);
    // Negativo: as novidades ficam no topo da loja; estampa na ordem dos prefixos, modelo e cor logo depois.
    const ordem = -(prefixos.length - estampaRank.get(pl.prefixo)) * 1000 + pl.rank * 10 + ci;
    slugsNovos.add(slug);
    console.log(`  ${slug} | ${c.cor} ${c.hex ?? ""} | custo ${c.custo.toFixed(2)} -> R$ ${preco.toFixed(2)} (original ${precoOriginal.toFixed(2)}) | ${tamanhos.join(",")} | ordem ${ordem} | ${c.imagens.length} fotos`);
    if (!aplicar) continue;
    try {
      let criadoId = null;
      try {
      const [criado] = await sb("POST", "/loja_produtos", {
        slug, nome, categoria, descricao: pl.descricao, preco, preco_original: precoOriginal, tamanhos, tamanhos_esgotados: [], esgotado: false, ativo: true, ordem,
        youdraw_skus: c.skus, estampa: pl.prefixo, modelo: pl.modelo, cor: c.cor, cor_hex: c.hex,
      }, { Prefer: "return=representation" });
      criadoId = criado.id;
      let ordemFoto = 0;
      for (const url of c.imagens.slice(0, MAX_FOTOS)) {
        await sb("POST", "/loja_imagens", { produto_id: criado.id, ordem: ordemFoto++, dados: await fotoJpeg(url) });
      }
      criados++;
      } catch (e) {
        // Produto pela metade (foto falhou) é apagado: rodar de novo recria inteiro, sem duplicar.
        if (criadoId) await sb("DELETE", `/loja_produtos?id=eq.${criadoId}`).catch(() => {});
        throw e;
      }
    } catch (e) {
      falhas++;
      console.error(`  FALHOU ${slug}: ${e.message}`);
    }
  }
}
console.log(`\n${aplicar ? "Gravados" : "Simulação — gravaria"}: ${aplicar ? criados : slugsNovos.size} | já existiam (pulados): ${pulados} | fotos refeitas: ${fotosAtualizadas} | falhas: ${falhas}`);
