import { cn } from "@/lib/utils";

/**
 * Marca FlowFight em PNG transparente, na paleta exclusiva (Azul Tatame +
 * Laranja Grau), sem placa de fundo. `variant="light"` é a versão clara para
 * fundos escuros (menu lateral Azul Tatame); `compact` usa só o símbolo.
 */
export function Logo({
  className,
  variant = "dark",
  compact = false,
}: {
  className?: string;
  variant?: "dark" | "light";
  compact?: boolean;
}) {
  const claro = variant === "light";
  const src = compact
    ? claro
      ? "/flowfight-simbolo-claro.png"
      : "/flowfight-simbolo.png"
    : claro
      ? "/flowfight-logo-claro.png"
      : "/flowfight-logo.png";
  return (
    <span className={cn("inline-flex shrink-0 items-center", className)}>
      <img
        src={src}
        alt="FlowFight, gestão de lutas"
        width={480}
        height={compact ? 250 : 232}
        className={compact ? "h-9 w-auto" : "h-11 w-auto"}
      />
    </span>
  );
}
