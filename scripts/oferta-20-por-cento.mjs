// Oferta: preco = custo x 1,2 (arredondado para cima, terminando em ,90); o preco de hoje vira `preco_original` (riscado).
// Só produtos com SKU da YouDraw e custo conhecido. Idempotente: quem já tem preco_original não é tocado. Simulação por padrão.
import {readFileSync,writeFileSync} from "node:fs";import {homedir} from "node:os";
const aplicar=process.argv.includes("--aplicar");const MARKUP=1.2;
const env={};for(const l of readFileSync(`${homedir()}/portal/.env`,"utf8").split("\n")){const m=/^([A-Z0-9_]+)=(.*)$/.exec(l.trim());if(m)env[m[1]]=m[2].replace(/^["']|["']$/g,"")}
const yd=async p=>{for(let t=0;t<8;t++){const r=await fetch("https://api.youdraw.com.br/api/v1"+p,{headers:{Authorization:"Bearer "+env.YOUDRAW_API_KEY}});if(r.status===429){await new Promise(z=>setTimeout(z,(t+1)*4000));continue}if(!r.ok)throw new Error("YouDraw "+r.status);const j=await r.json();return j.data??j}throw new Error("YouDraw 429 persistente")};
const custo=new Map();
for(const p of await yd("/products?per_page=100")){const d=await yd("/products/"+p.id);for(const v of d.variants??[])if(v.sku)custo.set(v.sku,(v.production_cost?.amount_cents??0)/100)}
const H={apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:"Bearer "+env.SUPABASE_SERVICE_ROLE_KEY,"Content-Type":"application/json"};
const B=env.SUPABASE_URL+"/rest/v1/loja_produtos";
const rows=await (await fetch(B+"?select=id,slug,preco,preco_original,youdraw_skus&limit=2000",{headers:H})).json();
if(!Array.isArray(rows))throw new Error("Sem a coluna preco_original? "+JSON.stringify(rows).slice(0,200));
const novoPreco=c=>Math.ceil(c*MARKUP+0.1)-0.1;
const plano=[];let pulados=0,semCusto=0;
for(const r of rows){const skus=Object.values(r.youdraw_skus||{});if(!skus.length){semCusto++;continue}
 if(r.preco_original!=null){pulados++;continue}
 const cs=skus.map(s=>custo.get(s)).filter(x=>x>0);if(!cs.length){semCusto++;continue}
 const c=Math.max(...cs);const np=Math.round(novoPreco(c)*100)/100;
 if(!(np<Number(r.preco))){console.log("SEM OFERTA (novo >= atual):",r.slug,r.preco,np);continue}
 plano.push({id:r.id,slug:r.slug,atual:Number(r.preco),custo:c,novo:np})}
console.log(`produtos ${rows.length} | a atualizar ${plano.length} | já em oferta ${pulados} | sem YouDraw/custo ${semCusto}`);
const pct=plano.map(p=>(p.novo/p.custo-1)*100);console.log("margem sobre custo: min",Math.min(...pct).toFixed(1),"% max",Math.max(...pct).toFixed(1),"%");
const ex=new Map();for(const p of plano){const k=p.atual+">"+p.novo;if(!ex.has(k))ex.set(k,p)}
for(const p of ex.values())console.log(" ",p.slug.slice(-34).padEnd(34),"custo",p.custo.toFixed(2),"| de",p.atual.toFixed(2),"por",p.novo.toFixed(2),"(-"+Math.round((1-p.novo/p.atual)*100)+"%)");
if(aplicar){writeFileSync(`${homedir()}/importador/precos-antes-oferta.json`,JSON.stringify(rows.map(r=>({id:r.id,slug:r.slug,preco:r.preco,preco_original:r.preco_original}))));
 let ok=0,falhas=0;for(const p of plano){const x=await fetch(`${B}?id=eq.${p.id}`,{method:"PATCH",headers:H,body:JSON.stringify({preco_original:p.atual,preco:p.novo})});if(x.ok)ok++;else{falhas++;console.error("FALHOU",p.slug,x.status,(await x.text()).slice(0,150))}}
 console.log("aplicado:",ok,"falhas:",falhas)}else console.log("simulacao (nada gravado)");
