import { Baby, UserRound } from "lucide-react";

/** Ícones da escolha Adulto / Kids da matrícula. */
export function PecasAdulto({ className }: { className?: string }) {
  return <UserRound aria-hidden="true" strokeWidth={1.5} className={className ? `${className} aspect-square text-primary` : "aspect-square text-primary"} />;
}

export function PecaKids({ className }: { className?: string }) {
  return <Baby aria-hidden="true" strokeWidth={1.5} className={className ? `${className} aspect-square text-primary` : "aspect-square text-primary"} />;
}
