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
      <span className="relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-sm bg-foreground">
        <span className="relative font-display text-lg leading-none text-background">C</span>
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