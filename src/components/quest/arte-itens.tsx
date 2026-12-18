import type { ReactNode } from "react";
import type { Slot } from "@/lib/quest-baus";
import { QUADRO, type ItemVisual } from "@/lib/quest-visual";
import { CORES_RARIDADE } from "./raridade";

/**
 * Desenho vetorial dos itens, no MESMO quadro do Flowzinho (441×720): cada peça já nasce na posição certa (olhos em y≈157, topo da cabeça em
 * y≈5, lapela esquerda em (180,350), manga direita em (385,385), punho esquerdo em (60,468)...), então nada é posicionado depois.
 * Um item com `camada` (PNG transparente 441×720) usa a imagem no lugar do desenho. Item novo, sem desenho aqui, ganha a peça genérica do
 * seu tipo, na cor da raridade. Tudo é cosmético: nada daqui toca em faixa, grau ou graduação.
 */

const LARANJA = "#FF7A00";
const PRETO = "#15151a";
const OURO = "#E8B923";
const OURO_ESCURO = "#7A5200";

type Desenho = (props: { raridade: ItemVisual["raridade"] }) => ReactNode;

/** Coroa de cinco pontas, assentada no topo da cabeça. */
const Coroa: Desenho = () => (
  <>
    <path
      d="M148 78 L152 18 L188 46 L222 6 L256 46 L292 18 L296 78 Z"
      fill={OURO}
      stroke={OURO_ESCURO}
      strokeWidth="4"
      strokeLinejoin="round"
    />
    <rect
      x="148"
      y="66"
      width="148"
      height="14"
      rx="3"
      fill="#F5D060"
      stroke={OURO_ESCURO}
      strokeWidth="3"
    />
    <circle cx="222" cy="73" r="5" fill="#D93A3A" />
    <circle cx="186" cy="73" r="4" fill="#3B82F6" />
    <circle cx="258" cy="73" r="4" fill="#3B82F6" />
  </>
);

const ARTE: Record<string, Desenho> = {
  // ---- Chapéus (topo da cabeça) ----
  "bone-progressive": () => (
    <>
      <path d="M122 96 C116 -8 326 -8 328 92 Z" fill={PRETO} />
      <path d="M200 6 C230 -2 262 6 280 18 L262 92 L214 92 Z" fill={LARANJA} opacity="0.95" />
      <circle cx="224" cy="7" r="7" fill={LARANJA} stroke={PRETO} strokeWidth="2" />
      <path
        d="M128 92 Q56 98 66 120 Q150 124 240 102 Z"
        fill={LARANJA}
        stroke={PRETO}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <text
        x="226"
        y="70"
        textAnchor="middle"
        fontSize="36"
        fontWeight="800"
        fill={PRETO}
        fontFamily="system-ui, sans-serif"
      >
        P
      </text>
    </>
  ),
  "bandana-preta": () => (
    <>
      <path
        d="M116 80 Q222 50 332 70 L330 104 Q222 82 118 112 Z"
        fill={PRETO}
        stroke="#000"
        strokeWidth="2"
      />
      <path d="M332 70 L378 50 L366 92 Z" fill={PRETO} />
      <path d="M330 90 L374 104 L352 120 Z" fill={PRETO} />
      {[150, 190, 230, 270, 308].map((x) => (
        <circle
          key={x}
          cx={x}
          cy={x < 230 ? 90 - (x - 150) * 0.06 : 82 - (x - 230) * 0.05}
          r="3"
          fill="#f5f5f5"
        />
      ))}
    </>
  ),
  "chapeu-de-explorador": () => (
    <>
      <ellipse cx="222" cy="86" rx="170" ry="30" fill="#C8A15A" stroke="#7A5A22" strokeWidth="4" />
      <path d="M140 86 C138 8 306 8 304 86 Z" fill="#D8B26A" stroke="#7A5A22" strokeWidth="4" />
      <path d="M142 74 Q222 92 302 74 L303 90 Q222 108 141 90 Z" fill="#6B3E1E" />
    </>
  ),
  "capuz-do-mestre": () => (
    <>
      <path
        d="M92 178 C70 36 148 -10 222 -10 C300 -10 372 36 346 170 C338 104 296 56 222 56 C148 56 100 108 92 178 Z"
        fill="#1d1d24"
        stroke="#000"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M104 168 C112 108 152 66 222 66 C292 66 330 108 336 164"
        fill="none"
        stroke={LARANJA}
        strokeWidth="5"
        strokeLinecap="round"
      />
    </>
  ),
  "coroa-de-ouro": Coroa,
  "chapeu-de-festa": () => (
    <>
      <path
        d="M174 72 L284 60 L236 -26 Z"
        fill="#7E22CE"
        stroke="#4C1D95"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M190 62 L230 6 M222 66 L246 18 M254 62 L258 30"
        stroke="#F0ABFC"
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
      <circle cx="236" cy="-26" r="10" fill="#FACC15" stroke="#B45309" strokeWidth="2" />
    </>
  ),

  // ---- Óculos (olhos: esquerdo (192,162), direito (262,152)) ----
  "oculos-retro": () => (
    <>
      <path
        d="M160 160 L116 166 M294 150 L328 142"
        stroke="#6b3f1d"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle
        cx="192"
        cy="162"
        r="33"
        fill="rgba(40,30,20,0.22)"
        stroke="#6b3f1d"
        strokeWidth="7"
      />
      <circle
        cx="262"
        cy="152"
        r="33"
        fill="rgba(40,30,20,0.22)"
        stroke="#6b3f1d"
        strokeWidth="7"
      />
      <path
        d="M224 156 Q227 148 230 153"
        fill="none"
        stroke="#6b3f1d"
        strokeWidth="6"
        strokeLinecap="round"
      />
    </>
  ),
  "oculos-de-campeao": () => (
    <>
      <path
        d="M150 156 L116 164 M312 134 L330 138"
        stroke="#C9CED6"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M148 150 Q150 128 190 130 L294 118 Q322 124 316 148 Q312 178 276 176 L254 162 Q232 158 218 166 Q198 184 168 180 Q146 174 148 150 Z"
        fill="rgba(30,70,140,0.38)"
        stroke="#C9CED6"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M166 142 Q184 136 200 140 M262 130 Q282 128 296 134"
        stroke="rgba(255,255,255,0.7)"
        strokeWidth="4"
        strokeLinecap="round"
        fill="none"
      />
    </>
  ),
  "oculos-dourados": () => (
    <>
      <path
        d="M154 150 L118 160 M296 140 L328 140"
        stroke="#D4A017"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M152 142 Q192 128 232 146 Q228 192 192 194 Q152 190 152 142 Z"
        fill="rgba(240,200,60,0.26)"
        stroke="#D4A017"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M232 134 Q272 118 306 136 Q304 182 266 184 Q230 180 232 134 Z"
        fill="rgba(240,200,60,0.26)"
        stroke="#D4A017"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <path
        d="M228 140 Q232 130 238 132"
        fill="none"
        stroke="#D4A017"
        strokeWidth="5"
        strokeLinecap="round"
      />
    </>
  ),

  // ---- Broches (lapela esquerda do kimono, por volta de (180,350)) ----
  "broche-do-gorila": () => (
    <>
      <circle cx="180" cy="350" r="19" fill="#1b1b1f" stroke={LARANJA} strokeWidth="4" />
      <circle cx="180" cy="352" r="10" fill="#7a5a46" />
      <circle cx="176" cy="350" r="2" fill="#fff" />
      <circle cx="185" cy="350" r="2" fill="#fff" />
      <path
        d="M175 357 Q180 361 185 357"
        stroke="#1b1b1f"
        strokeWidth="2"
        fill="none"
        strokeLinecap="round"
      />
    </>
  ),
  "broche-da-constancia": () => (
    <>
      <circle cx="180" cy="350" r="19" fill={LARANJA} stroke={PRETO} strokeWidth="4" />
      <path
        d="M180 336 C188 346 192 350 190 358 C188 366 172 366 170 358 C169 352 174 350 176 344 C177 341 180 340 180 336 Z"
        fill="#fff7e0"
      />
    </>
  ),
  "broche-diamante": () => (
    <>
      <path
        d="M180 328 L200 348 L180 378 L160 348 Z"
        fill="#9BD8F5"
        stroke="#4FA6D8"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M160 348 H200 M172 338 L180 378 M188 338 L180 378 M172 338 L180 328 L188 338"
        stroke="#fff"
        strokeOpacity="0.85"
        strokeWidth="2"
        fill="none"
      />
    </>
  ),

  // ---- Patches (manga direita, por volta de (385,385)) ----
  "patch-iniciante": () => (
    <>
      <path
        d="M362 356 H408 V396 Q408 420 385 430 Q362 420 362 396 Z"
        fill="#f5f5f5"
        stroke={PRETO}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M385 372 L390 386 L405 386 L393 395 L398 409 L385 400 L372 409 L377 395 L365 386 L380 386 Z"
        fill={LARANJA}
      />
    </>
  ),
  "patch-guerreiro": () => (
    <>
      <path
        d="M362 356 H408 V396 Q408 420 385 430 Q362 420 362 396 Z"
        fill={PRETO}
        stroke={LARANJA}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M371 372 L399 410 M399 372 L371 410"
        stroke="#f5f5f5"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M368 376 L376 368 M402 376 L394 368"
        stroke={LARANJA}
        strokeWidth="4"
        strokeLinecap="round"
      />
    </>
  ),
  "patch-lendario": () => (
    <>
      <path
        d="M362 356 H408 V396 Q408 420 385 430 Q362 420 362 396 Z"
        fill="#B8860B"
        stroke={OURO_ESCURO}
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path
        d="M385 366 L391 384 L410 384 L395 395 L401 413 L385 402 L369 413 L375 395 L360 384 L379 384 Z"
        fill="#FDE68A"
        stroke={OURO_ESCURO}
        strokeWidth="2"
      />
    </>
  ),
  "patch-aniversario": () => (
    <>
      <circle cx="385" cy="394" r="26" fill="#7E22CE" stroke="#F0ABFC" strokeWidth="4" />
      <path
        d="M385 374 L390 388 L405 388 L393 397 L398 411 L385 402 L372 411 L377 397 L365 388 L380 388 Z"
        fill="#FACC15"
      />
    </>
  ),

  // ---- Acessórios ----
  "faixa-de-cabeca": () => (
    <>
      <path
        d="M118 96 Q222 56 332 78 L330 100 Q222 78 120 118 Z"
        fill={LARANJA}
        stroke={PRETO}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M122 106 Q222 66 330 90"
        fill="none"
        stroke={PRETO}
        strokeWidth="3"
        strokeDasharray="8 6"
      />
    </>
  ),
  "pulseira-de-treino": () => (
    <>
      <ellipse
        cx="58"
        cy="470"
        rx="44"
        ry="14"
        transform="rotate(-8 58 470)"
        fill={LARANJA}
        stroke={PRETO}
        strokeWidth="3"
      />
      <ellipse
        cx="58"
        cy="470"
        rx="44"
        ry="5"
        transform="rotate(-8 58 470)"
        fill={PRETO}
        opacity="0.55"
      />
    </>
  ),
  "colar-do-tatame": () => (
    <>
      <path
        d="M170 270 Q222 346 300 266"
        fill="none"
        stroke="#D4A017"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <circle cx="218" cy="320" r="15" fill="#FFD76A" stroke={OURO_ESCURO} strokeWidth="3" />
      <path
        d="M210 320 L226 320 M218 312 L218 328"
        stroke={OURO_ESCURO}
        strokeWidth="3"
        strokeLinecap="round"
      />
    </>
  ),
  // A capa vai ATRÁS do Flowzinho: só aparece nas bordas, em volta do corpo.
  "capa-do-campeao": () => (
    <>
      <defs>
        <linearGradient id="capa-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#D93A3A" />
          <stop offset="1" stopColor="#7F1D1D" />
        </linearGradient>
      </defs>
      <path
        d="M118 252 C32 330 14 520 42 696 C150 718 300 718 402 696 C430 520 410 330 326 248 Z"
        fill="url(#capa-grad)"
        stroke="#5b1414"
        strokeWidth="4"
        strokeLinejoin="round"
      />
    </>
  ),

  // ---- Detalhes do kimono (bordas da lapela e punhos) ----
  "detalhe-laranja-no-kimono": () => (
    <>
      <path
        d="M126 250 L252 436 M302 258 L262 432"
        fill="none"
        stroke={LARANJA}
        strokeWidth="7"
        strokeLinecap="round"
      />
      <path
        d="M16 440 Q56 458 98 448 M344 442 Q392 458 434 440"
        fill="none"
        stroke={LARANJA}
        strokeWidth="6"
        strokeLinecap="round"
      />
    </>
  ),
  "bordado-dourado-no-kimono": () => (
    <>
      <path
        d="M126 250 L252 436 M302 258 L262 432"
        fill="none"
        stroke={OURO}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="12 7"
      />
      <path
        d="M16 440 Q56 458 98 448 M344 442 Q392 458 434 440"
        fill="none"
        stroke={OURO}
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="10 6"
      />
      <path
        d="M78 660 H216 M232 660 H366"
        fill="none"
        stroke={OURO}
        strokeWidth="4"
        strokeLinecap="round"
        strokeDasharray="10 6"
      />
    </>
  ),

  // ---- Comemorativos (peito) ----
  "trofeu-de-evento": () => (
    <>
      <path
        d="M160 384 H206 M183 384 V404 M168 404 H198"
        stroke={OURO_ESCURO}
        strokeWidth="5"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d="M160 366 H206 Q206 392 183 392 Q160 392 160 366 Z"
        fill={OURO}
        stroke={OURO_ESCURO}
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M160 370 Q148 372 152 382 Q156 388 163 386 M206 370 Q218 372 214 382 Q210 388 203 386"
        fill="none"
        stroke={OURO_ESCURO}
        strokeWidth="3"
      />
    </>
  ),
  "medalha-comemorativa": () => (
    <>
      <path
        d="M192 286 L222 360 L236 352 L212 284 Z"
        fill="#2563EB"
        stroke="#1E3A8A"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M232 284 L206 352 L222 362 L252 290 Z"
        fill="#D93A3A"
        stroke="#7F1D1D"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="214" cy="378" r="22" fill={OURO} stroke={OURO_ESCURO} strokeWidth="4" />
      <path
        d="M214 364 L218 374 L229 374 L220 381 L223 391 L214 385 L205 391 L208 381 L199 374 L210 374 Z"
        fill="#FFF3B0"
      />
    </>
  ),
};

/** Peça genérica de cada tipo, na cor da raridade, para o item novo que ainda não tem desenho próprio. */
function Generico({ slot, raridade }: { slot: Slot; raridade: ItemVisual["raridade"] }) {
  const [escuro, claro] = CORES_RARIDADE[raridade] ?? CORES_RARIDADE.bronze;
  const marca = { fill: claro, stroke: escuro, strokeWidth: 4 } as const;
  switch (slot) {
    case "chapeu":
      return <path d="M128 92 C124 8 320 8 322 90 Z" {...marca} />;
    case "oculos":
      return (
        <path
          d="M152 150 Q192 130 232 150 Q232 186 192 190 Q152 186 152 150 Z M232 140 Q272 122 308 142 Q306 180 268 182 Q232 178 232 140 Z"
          fill="rgba(0,0,0,0.2)"
          stroke={escuro}
          strokeWidth="6"
        />
      );
    case "broche":
      return <circle cx="180" cy="350" r="18" {...marca} />;
    case "patch":
      return <path d="M362 356 H408 V396 Q408 420 385 430 Q362 420 362 396 Z" {...marca} />;
    case "acessorio":
      return (
        <path
          d="M170 270 Q222 346 300 266"
          fill="none"
          stroke={escuro}
          strokeWidth="6"
          strokeLinecap="round"
        />
      );
    case "kimono":
      return (
        <path
          d="M126 250 L252 436 M302 258 L262 432"
          fill="none"
          stroke={claro}
          strokeWidth="7"
          strokeLinecap="round"
        />
      );
    case "comemorativo":
      return <circle cx="190" cy="400" r="18" {...marca} />;
  }
}

/** A camada de UM item: a imagem PNG (se houver) ou o desenho vetorial dele (ou a peça genérica do tipo). */
export function ArteDoItem({ item }: { item: ItemVisual }) {
  if (item.camada) {
    return (
      <image
        href={item.camada}
        x={0}
        y={0}
        width={QUADRO.largura}
        height={QUADRO.altura}
        preserveAspectRatio="none"
      />
    );
  }
  const Desenhar = ARTE[item.codigo];
  return (
    <g data-item={item.codigo}>
      {Desenhar ? (
        <Desenhar raridade={item.raridade} />
      ) : (
        <Generico slot={item.slot} raridade={item.raridade} />
      )}
    </g>
  );
}

/** Os códigos que têm desenho próprio (usado só em testes e na administração). */
export const CODIGOS_COM_ARTE: readonly string[] = Object.keys(ARTE);
