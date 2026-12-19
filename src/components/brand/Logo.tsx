import { cn } from "@/lib/utils";

/** Marca FlowFight Academy: quadrado vermelho com o "F" e o nome ao lado. */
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
      <svg
        viewBox="0 0 64 64"
        width={40}
        height={40}
        role="img"
        aria-label="FlowFight Academy"
        className="h-10 w-10 shrink-0 rounded-[8px]"
      >
        <rect width="64" height="64" fill="#D71920" />
        <path d="M20 14h26v9H30v7h14v9H30v11h-10z" fill="#FFFFFF" />
      </svg>
      {!compact && (
        <span className="flex flex-col leading-none text-left">
          <span
            className={cn(
              "font-display text-fluid-base font-extrabold tracking-tight",
              variant === "light" ? "text-foreground" : "text-foreground",
            )}
          >
            FlowFight
          </span>
          <span className="eyebrow mt-1 text-muted-foreground opacity-80">Academy</span>
        </span>
      )}
    </span>
  );
}
