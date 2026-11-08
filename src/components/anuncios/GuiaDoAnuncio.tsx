import { ImageIcon, Info, Link2, Type } from "lucide-react";
import { IMAGEM_RECOMENDADA, LADO_MINIMO_IDEAL, LADO_MINIMO_RECUSA, LIMITES_ANUNCIO } from "@/lib/anuncios";

/** Guia de medidas e formatos, sempre visível na aba de anúncios, para ninguém errar ao montar o anúncio. */
export function GuiaDoAnuncio() {
  return (
    <section aria-labelledby="guia-anuncio" className="mb-8 rounded-xl border border-border bg-card p-5">
      <div className="mb-4 flex items-center gap-2">
        <Info className="h-4 w-4 text-accent" aria-hidden />
        <h2 id="guia-anuncio" className="font-display text-fluid-lg">
          Como montar o anúncio
        </h2>
      </div>

      <div className="grid gap-5 md:grid-cols-3">
        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <ImageIcon className="h-4 w-4 text-accent" aria-hidden /> Imagem
          </p>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li>
              <strong className="text-foreground">Formato:</strong> JPG, PNG, WebP ou GIF (GIF vira imagem parada).
            </li>
            <li>
              <strong className="text-foreground">Tamanho ideal:</strong> {IMAGEM_RECOMENDADA}×{IMAGEM_RECOMENDADA} px, <strong className="text-foreground">quadrada</strong>.
            </li>
            <li>
              <strong className="text-foreground">Mínimo:</strong> {LADO_MINIMO_RECUSA} px de lado (abaixo de {LADO_MINIMO_IDEAL} px pode ficar borrada).
            </li>
            <li>
              <strong className="text-foreground">Peso:</strong> até 15 MB. O sistema reduz sozinho.
            </li>
            <li>Aparece <strong className="text-foreground">quadrada</strong>. Se não for, as laterais são cortadas: deixe o assunto no centro e evite letras pequenas na imagem.</li>
          </ul>
        </div>

        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Type className="h-4 w-4 text-accent" aria-hidden /> Textos
          </p>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li>
              <strong className="text-foreground">Título:</strong> 3 a {LIMITES_ANUNCIO.titulo} caracteres. Aparece em 1 linha; o que passar vira “…”.
            </li>
            <li>
              <strong className="text-foreground">Texto:</strong> 3 a {LIMITES_ANUNCIO.texto} caracteres. Aparece em até 2 linhas; o que passar vira “…”.
            </li>
            <li>
              <strong className="text-foreground">Botão:</strong> 2 a {LIMITES_ANUNCIO.rotuloLink} caracteres (ex.: “Quero a minha”).
            </li>
            <li>Escreva só texto simples: não use código nem formatação.</li>
          </ul>
        </div>

        <div>
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
            <Link2 className="h-4 w-4 text-accent" aria-hidden /> Link do botão
          </p>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li>
              Tem que começar com <strong className="text-foreground">https://</strong>. Link e botão andam juntos: um sem o outro não funciona.
            </li>
            <li>
              WhatsApp: <code className="rounded bg-muted px-1 text-xs">https://wa.me/5511999999999</code> (55 + DDD + número, só dígitos).
            </li>
            <li>Instagram, site ou página de produto: cole o endereço completo.</li>
            <li>O link abre em outra aba.</li>
          </ul>
        </div>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[28rem] text-left text-sm">
          <caption className="mb-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Como aparece em cada tela
          </caption>
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1.5 pr-4 font-medium">Tela</th>
              <th className="py-1.5 pr-4 font-medium">Imagem na faixa</th>
              <th className="py-1.5 font-medium">Botão</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            <tr>
              <td className="py-1.5 pr-4">Celular</td>
              <td className="py-1.5 pr-4">48 × 48 px, ao lado do texto</td>
              <td className="py-1.5">Largura toda, embaixo do texto</td>
            </tr>
            <tr>
              <td className="py-1.5 pr-4">Tablet</td>
              <td className="py-1.5 pr-4">56 × 56 px</td>
              <td className="py-1.5">À direita, na mesma linha</td>
            </tr>
            <tr>
              <td className="py-1.5 pr-4">Computador</td>
              <td className="py-1.5 pr-4">64 × 64 px</td>
              <td className="py-1.5">À direita, na mesma linha</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}
