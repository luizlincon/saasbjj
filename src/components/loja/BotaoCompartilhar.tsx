import { Share2 } from "lucide-react";
import { toast } from "sonner";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Compartilhar um produto da loja. No celular abre a folha de compartilhamento do aparelho (WhatsApp, Instagram, etc.);
 * onde ela não existe, copia o link. O endereço é sempre o da página do produto.
 */
export function BotaoCompartilhar({ slug, nome, preco, compacto, className }: { slug: string; nome: string; preco: number; compacto?: boolean; className?: string }) {
  const compartilhar = async (ev: React.MouseEvent) => {
    // Dentro do cartão da vitrine o botão fica sobre um link: não pode abrir o produto.
    ev.preventDefault();
    ev.stopPropagation();
    const url = `${window.location.origin}/loja/${slug}`;
    const texto = `Olha essa da +Progressive Shop: ${nome} · ${money(preco)}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: nome, text: texto, url });
      } catch {
        // A pessoa fechou a folha de compartilhamento: nada a fazer.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(`${texto}\n${url}`);
      toast.success("Link copiado! É só colar e enviar.");
    } catch {
      toast.error("Não consegui copiar o link.");
    }
  };

  if (compacto) {
    return (
      <button
        type="button"
        onClick={compartilhar}
        aria-label={`Compartilhar ${nome}`}
        title="Compartilhar"
        className={cn("flex h-10 w-10 items-center justify-center rounded-full bg-background/90 text-foreground shadow-sm transition-opacity hover:opacity-70", className)}
      >
        <Share2 className="h-4 w-4" aria-hidden />
      </button>
    );
  }
  return (
    <button
      type="button"
      onClick={compartilhar}
      className={cn("flex h-12 w-full items-center justify-center gap-2 border border-foreground text-xs font-semibold uppercase tracking-[0.25em] transition-colors hover:bg-foreground hover:text-background", className)}
    >
      <Share2 className="h-4 w-4" aria-hidden /> Compartilhar
    </button>
  );
}
