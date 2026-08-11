import { cn } from "@/lib/utils";

const TONES = {
  success: "bg-accent/12 text-accent border-accent/25",
  danger: "bg-destructive/12 text-destructive border-destructive/25",
  warning: "bg-warning/15 text-warning border-warning/30",
  muted: "bg-muted/10 text-muted border-border",
  gold: "bg-accent/10 text-accent border-accent/40",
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
