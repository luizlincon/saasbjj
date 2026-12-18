import { cn } from "@/lib/utils";

/**
 * Marca FlowFight oficial (a mesma de www.flowfight.com.br). O arquivo tem fundo transparente e o "Flow" é branco,
 * por isso ele sempre fica sobre uma placa escura, em qualquer fundo. `compact` usa só o símbolo.
 */
export function Logo({
  className,
  compact = false,
}: {
  className?: string;
  variant?: "dark" | "light";
  compact?: boolean;
}) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg bg-[#0a0a0a]",
        compact ? "h-10 w-10 p-1.5" : "h-12 px-3.5",
        className,
      )}
    >
      {compact ? (
        <img src="/flowfight-simbolo.png" alt="FlowFight" width={275} height={143} className="h-auto w-full" />
      ) : (
        <img src="/flowfight-logo.png" alt="FlowFight, gestão de lutas" width={480} height={232} className="h-9 w-auto" />
      )}
    </span>
  );
}
