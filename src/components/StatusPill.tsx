import { cn } from "@/lib/utils";

const TONES = {
  success: "bg-success/12 text-success border-success/25",
  danger: "bg-primary/12 text-primary border-primary/25",
  warning: "bg-warning/15 text-warning border-warning/30",
  muted: "bg-muted text-muted-foreground border-border",
  gold: "bg-gold-soft text-gold-foreground border-gold/40",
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
