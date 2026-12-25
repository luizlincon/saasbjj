import { cn } from "@/lib/utils";

const TONES = {
  success: "bg-success/15 text-success border-success/40",
  danger: "bg-destructive/15 text-destructive border-destructive/45",
  warning: "bg-warning/15 text-warning border-warning/40",
  muted: "bg-muted/10 text-muted-foreground border-border",
  // Laranja Grau com texto Marrom Faixa (legível sobre Branco Kimono).
  gold: "bg-[#FF7A1A]/15 text-[#6B3A1F] border-[#FF7A1A]/50",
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
