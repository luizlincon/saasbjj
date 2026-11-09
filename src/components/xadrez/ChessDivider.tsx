import { cn } from "@/lib/utils";

/** Faixa fina quadriculada entre seções. Decorativa. */
export function ChessDivider({ className }: { className?: string }) {
  return <div aria-hidden="true" role="presentation" className={cn("chess-divider h-2.5 w-full", className)} />;
}
