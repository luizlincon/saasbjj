import type { Raridade } from "@/lib/quest-medalhas";

/** Cores por raridade: [escuro, claro, brilho]. Usadas pelos emblemas de medalha e de item e pelos baús. */
export const CORES_RARIDADE: Record<Raridade, [string, string, string]> = {
  bronze: ["#9A5B24", "#E8A96B", "rgba(232,169,107,0.45)"],
  prata: ["#6B7280", "#E5E7EB", "rgba(229,231,235,0.4)"],
  ouro: ["#B8860B", "#FDE68A", "rgba(250,204,21,0.5)"],
  especial: ["#7E22CE", "#F0ABFC", "rgba(192,132,252,0.5)"],
};
