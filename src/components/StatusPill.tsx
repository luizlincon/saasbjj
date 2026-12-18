import { cn } from "@/lib/utils";

const TONES = {
  success: "bg-success/15 text-success border-success/40",
  danger: "bg-destructive/15 text-destructive border-destructive/45",
  warning: "bg-warning/15 text-warning border-warning/40",
  muted: "bg-muted/10 text-muted border-border",
  // Dourado de verdade (o token `accent` do tema claro é cinza quase branco: o texto sumia).
  gold: "bg-[oklch(80%_0.15_85/0.2)] text-[oklch(42%_0.09_75)] border-[oklch(68%_0.13_80/0.55)]",
} as const;

export type Tone = keyof typeof TONES;

export function StatusPill({
  tone = "muted",
  children,
  className,
}: {
  tone?: Tone;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold",
        TONES[tone],
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {children}
    </span>
  );
}
