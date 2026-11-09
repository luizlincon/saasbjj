import { cn } from "@/lib/utils";
import logoCheckmat from "@/assets/logo-checkmat.webp";

export function Logo({
  className,
  variant = "dark",
  compact = false,
}: {
  className?: string;
  variant?: "dark" | "light";
  compact?: boolean;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {/* O arquivo traz margem branca em volta do quadrado preto: a escala corta a margem e deixa só o logo. */}
      <span className="relative block h-10 w-10 shrink-0 overflow-hidden rounded-[4px] bg-black ring-1 ring-white/30">
        <img src={logoCheckmat} alt="Checkmat" width={40} height={40} className="h-full w-full max-w-none scale-[1.32] object-cover" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none text-left">
          <span
            className={cn(
              "font-display text-fluid-base tracking-tight",
              variant === "light" ? "text-foreground" : "text-foreground",
            )}
          >
            Progressive
          </span>
          <span className="eyebrow mt-1 text-muted-foreground opacity-80">Checkmat BJJ</span>
        </span>
      )}
    </span>
  );
}