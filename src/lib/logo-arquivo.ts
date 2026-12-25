import { LOGO_LADOS, lerLogoEnviada } from "@/lib/logo-upload";

/** Arquivo de imagem -> PNG reduzido (mantém proporção e transparência). Só no navegador. */
export async function logoDoArquivo(arquivo: File): Promise<string> {
  if (!arquivo.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => erro(new Error("Não consegui abrir a imagem."));
      i.src = url;
    });
    const maior = Math.max(img.naturalWidth, img.naturalHeight);
    if (!maior) throw new Error("Não consegui abrir a imagem.");
    for (const lado of LOGO_LADOS) {
      const escala = Math.min(1, lado / maior);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * escala));
      c.height = Math.max(1, Math.round(img.naturalHeight * escala));
      const g = c.getContext("2d");
      if (!g) throw new Error("O navegador não preparou a imagem.");
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, 0, c.width, c.height);
      const dados = c.toDataURL("image/png");
      if (lerLogoEnviada(dados)) return dados;
    }
    throw new Error("A imagem ficou grande demais. Envie uma versão mais simples da logo.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
