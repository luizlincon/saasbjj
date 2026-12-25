/**
 * E-mail dos avisos: o texto vem escrito para o WhatsApp (`*negrito*`, `_itálico_`, link solto). Aqui vira HTML simples e
 * seguro (tudo escapado), com o link principal em botão e rodapé da academia. A versão em texto continua sendo enviada junto.
 */

const escapar = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const URL_RE = /https?:\/\/[^\s<>"]+/g;

/** Tira a pontuação que costuma colar no fim do link ("...pagar: https://x.com/a."). */
function separarPontuacao(url: string): [string, string] {
  const m = url.match(/[.,;:!?)]+$/);
  return m ? [url.slice(0, -m[0].length), m[0]] : [url, ""];
}

function formatarLinha(linha: string): string {
  let html = escapar(linha);
  html = html.replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>").replace(/(^|[\s(])_([^_\n]+)_(?=[\s).,!?]|$)/g, "$1<em>$2</em>");
  return html.replace(URL_RE, (achado) => {
    const [url, resto] = separarPontuacao(achado);
    return `<a href="${url}" style="color:#0E3A5D">${url}</a>${resto}`;
  });
}

/** Primeiro link http(s) do texto: vira o botão do e-mail. */
export function primeiroLink(texto: string): string | null {
  const achado = texto.match(URL_RE)?.[0];
  return achado ? separarPontuacao(achado)[0] : null;
}

export function montarEmailHtml(texto: string, opcoes: { assunto?: string | undefined; rotuloBotao?: string | undefined } = {}): string {
  const corpo = texto
    .replace(/\r\n/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 14px;line-height:1.55">${p.split("\n").map(formatarLinha).join("<br>")}</p>`)
    .join("");

  const link = primeiroLink(texto);
  const botao =
    link && opcoes.rotuloBotao
      ? `<p style="margin:22px 0"><a href="${escapar(link)}" style="background:#0E3A5D;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:bold;display:inline-block">${escapar(opcoes.rotuloBotao)}</a></p>`
      : "";

  return (
    `<!doctype html><html lang="pt-BR"><body style="margin:0;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#18181b">` +
    `<div style="max-width:560px;margin:0 auto;padding:24px 12px">` +
    `<div style="background:#0a0a0a;color:#ffffff;padding:16px 22px;border-radius:10px 10px 0 0;font-size:16px;letter-spacing:.5px"><strong>FLOWFIGHT</strong> BJJ</div>` +
    `<div style="background:#ffffff;padding:24px 22px;border-radius:0 0 10px 10px;font-size:15px">` +
    corpo +
    botao +
    `</div>` +
    `<p style="margin:14px 6px;font-size:12px;color:#71717a;line-height:1.5">Você recebe este e-mail por ser aluno(a) ou responsável na FlowFight Academy. ` +
    `Dúvidas? Responda pelo WhatsApp da academia.</p>` +
    `</div></body></html>`
  );
}

/** Rótulo do botão por tipo de aviso (sem rótulo = sem botão, o link continua no texto). */
export const ROTULO_BOTAO: Record<string, string> = {
  lembrete_vespera: "Pagar mensalidade",
  vencimento: "Pagar mensalidade",
  atraso: "Regularizar agora",
  cobranca_avulsa: "Ver cobrança",
};
