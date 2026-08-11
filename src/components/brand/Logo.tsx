import { cn } from "@/lib/utils";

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
      <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-sm bg-primary">
        <span className="absolute inset-x-0 bottom-0 h-1/3 bg-gold" />
        <span className="relative font-display text-lg leading-none text-primary-foreground">C</span>
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span
            className={cn(
              "font-display text-lg tracking-tight",
              variant === "light" ? "text-ink-foreground" : "text-foreground",
            )}
          >
            Progressive
          </span>
          <span className="eyebrow mt-0.5 text-primary">Checkmat BJJ</span>
        </span>
      )}
    </span>
  );
}
