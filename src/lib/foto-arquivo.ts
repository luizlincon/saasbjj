import { TAMANHO_FOTO, fotoValida } from "@/lib/foto-perfil";

/** Arquivo de imagem → JPEG quadrado de 320 px (recorte central), no formato que o servidor aceita. Só no navegador. */
export async function fotoDoArquivo(arquivo: File): Promise<string> {
  if (!arquivo.type.startsWith("image/")) throw new Error("Não é uma imagem.");
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => erro(new Error("Não consegui abrir a imagem."));
      i.src = url;
    });
    const lado = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = c.height = TAMANHO_FOTO;
    const g = c.getContext("2d");
    if (!g) throw new Error("O navegador não preparou a foto.");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, TAMANHO_FOTO, TAMANHO_FOTO);
    g.imageSmoothingQuality = "high";
    g.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, TAMANHO_FOTO, TAMANHO_FOTO);
    for (const q of [0.85, 0.7, 0.55]) {
      const d = c.toDataURL("image/jpeg", q);
      if (fotoValida(d)) return d;
    }
    throw new Error("Foto grande demais.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
