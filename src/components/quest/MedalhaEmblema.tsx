import {
  Award,
  CalendarCheck,
  Crown,
  Flame,
  Lock,
  Medal,
  Shield,
  Star,
  Swords,
  Target,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import type { Raridade } from "@/lib/quest-medalhas";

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
};

/** Cores do emblema por raridade: [escuro, claro, brilho]. */
const CORES: Record<Raridade, [string, string, string]> = {
  bronze: ["#9A5B24", "#E8A96B", "rgba(232,169,107,0.45)"],
  prata: ["#6B7280", "#E5E7EB", "rgba(229,231,235,0.4)"],
  ouro: ["#B8860B", "#FDE68A", "rgba(250,204,21,0.5)"],
  especial: ["#7E22CE", "#F0ABFC", "rgba(192,132,252,0.5)"],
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
}: {
  icone: string;
  imagem: string | null;
  raridade: Raridade;
  conquistada: boolean;
  tamanho?: keyof typeof TAMANHOS;
}) {
  const [imagemFalhou, setImagemFalhou] = useState(false);
  const [escuro, claro, brilho] = CORES[raridade] ?? CORES.bronze;
  const Icone = ICONES[icone] ?? Medal;
  const usaImagem = !!imagem && !imagemFalhou;

  return (
    <span
      aria-hidden
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${TAMANHOS[tamanho]} ${conquistada ? "" : "opacity-45 grayscale"}`}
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
