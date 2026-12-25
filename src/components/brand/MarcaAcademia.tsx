import { useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { corSegura, linkWhatsapp, logoSegura, type MarcaAcademia as Marca } from "@/lib/marca-academia";
import { cn } from "@/lib/utils";

/**
 * Cabeçalho de marca das páginas públicas: logo + nome DA ACADEMIA quando configurados,
 * senão a marca FlowFight. Logo/cor passam de novo pela validação aqui (defesa em profundidade:
 * nem valor vindo de cache/props injeta URL ou CSS arbitrário).
 */
export function MarcaAcademia({
  marca,
  mostrarNome = true,
  className,
  variant = "dark",
}: {
  marca: Marca | null | undefined;
  mostrarNome?: boolean;
  className?: string;
  /** "light" = logo clara, para fundo escuro (ex.: painel Azul Tatame do login). */
  variant?: "dark" | "light";
}) {
  const [logoQuebrou, setLogoQuebrou] = useState(false);
  const logo = logoQuebrou ? null : logoSegura(marca?.logoUrl);
  const cor = corSegura(marca?.corPrimaria);
  // Cor clara pede texto escuro (inicial e CTA não somem no fundo).
  const textoSobreCor = cor && parseInt(cor.slice(1), 16) > 0xd8d8d8 ? "#111111" : "#ffffff";
  if (!marca || (!logo && marca.slug === "flowfight")) {
    return className ? <Logo className={className} variant={variant} /> : <Logo variant={variant} />;
  }
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-3", className)}>
      {logo ? (
        <img
          src={logo}
          alt={marca.nome}
          className="h-12 w-auto max-w-40 shrink-0 rounded-lg object-contain"
          loading="eager"
          referrerPolicy="no-referrer"
          onError={() => setLogoQuebrou(true)}
        />
      ) : (
        <span
          aria-hidden
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg font-display text-xl font-extrabold"
          style={{ backgroundColor: cor ?? "#0E3A5D", color: textoSobreCor }}
        >
          {marca.nome.trim().charAt(0).toUpperCase()}
        </span>
      )}
      {mostrarNome && <span className="truncate font-display text-lg font-extrabold tracking-tight">{marca.nome}</span>}
    </span>
  );
}

/** Rodapé de contato da academia (endereço + WhatsApp), só quando configurado. */
export function ContatoAcademia({ marca, className }: { marca: Marca | null | undefined; className?: string }) {
  const whats = linkWhatsapp(marca);
  if (!marca || (!marca.endereco && !whats)) return null;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-4 gap-y-1", className)}>
      {marca.endereco && <span>{marca.endereco}</span>}
      {whats && (
        <a href={whats} target="_blank" rel="noopener noreferrer" className="font-semibold hover:underline">
          WhatsApp da academia
        </a>
      )}
    </span>
  );
}

/** Estilo de destaque (botão principal) na cor da academia, quando houver cor válida. */
export function estiloDestaque(marca: Marca | null | undefined): { backgroundColor: string; borderColor: string } | undefined {
  const cor = corSegura(marca?.corPrimaria);
  return cor ? { backgroundColor: cor, borderColor: cor } : undefined;
}
