import {
  Award,
  CalendarCheck,
  BadgeCheck,
  Crown,
  Flame,
  Gem,
  Glasses,
  Lock,
  Medal,
  Shield,
  Shirt,
  Sparkles,
  Star,
  Swords,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import type { Raridade } from "@/lib/quest-medalhas";
import { CORES_RARIDADE as CORES } from "./raridade";

const ICONES: Record<string, LucideIcon> = {
  medal: Medal,
  trophy: Trophy,
  shield: Shield,
  flame: Flame,
  target: Target,
  star: Star,
  award: Award,
  swords: Swords,
  "calendar-check": CalendarCheck,
  crown: Crown,
  glasses: Glasses,
  sparkles: Sparkles,
  shirt: Shirt,
  badge: BadgeCheck,
  gem: Gem,
};

const TAMANHOS = { sm: "h-12 w-12", md: "h-16 w-16", lg: "h-28 w-28" } as const;
const ICONE_TAMANHO = { sm: "h-6 w-6", md: "h-8 w-8", lg: "h-14 w-14" } as const;

/**
 * Emblema da medalha: arte própria (se a administração informou e ela carrega) ou o desenho padrão (ícone + cor da raridade).
 * Bloqueada fica em cinza com cadeado. Só mostra: nunca altera nada de graduação.
 */
export function MedalhaEmblema({
  icone,
  imagem,
  raridade,
  conquistada,
  tamanho = "md",
  reluzir = false,
}: {
  icone: string;
  imagem: string | null;
  raridade: Raridade;
  conquistada: boolean;
  tamanho?: keyof typeof TAMANHOS;
  /** Faz um brilho passar pela medalha (3 vezes): só para a recém-conquistada. */
  reluzir?: boolean;
}) {
  const [imagemFalhou, setImagemFalhou] = useState(false);
  const [escuro, claro, brilho] = CORES[raridade] ?? CORES.bronze;
  const Icone = ICONES[icone] ?? Medal;
  const usaImagem = !!imagem && !imagemFalhou;

  return (
    <span
      aria-hidden
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${TAMANHOS[tamanho]} ${conquistada ? "" : "opacity-45 grayscale"} ${reluzir && conquistada ? "quest-medalha-brilho" : ""}`}
      style={{
        background: usaImagem
          ? "transparent"
          : `radial-gradient(circle at 30% 25%, ${claro}, ${escuro} 75%)`,
        boxShadow: conquistada
          ? `0 0 0 2px ${escuro}, 0 4px 14px ${brilho}`
          : `0 0 0 2px ${escuro}`,
      }}
    >
      {usaImagem ? (
        <img
          src={imagem!}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full rounded-full object-cover"
          onError={() => setImagemFalhou(true)}
        />
      ) : (
        <Icone
          className={`${ICONE_TAMANHO[tamanho]} text-black/70 drop-shadow-[0_1px_0_rgba(255,255,255,0.5)]`}
          strokeWidth={2}
        />
      )}
      {!conquistada && (
        <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-background">
          <Lock className="h-3 w-3 text-muted-foreground" />
        </span>
      )}
    </span>
  );
}
