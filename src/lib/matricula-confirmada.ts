/** Textos da tela "matrícula confirmada" (puros, para testar). */

export function textosDaConfirmacao(opcoes: { ehKids: boolean; email: string | null }) {
  const { ehKids, email } = opcoes;
  return {
    acesso: email
      ? `Entre no portal com o e-mail ${email}.`
      : "Procure a recepção para receber o seu acesso ao portal.",
    senha: ehKids
      ? "No primeiro acesso a senha é o CPF do responsável, somente os números. O sistema pede para você criar uma nova senha."
      : "No primeiro acesso a senha é o seu CPF, somente os números. O sistema pede para você criar uma nova senha.",
    proximoPasso:
      "No próximo treino, passe na recepção para cadastrar o rosto (biometria): depois é só chegar e olhar para a câmera.",
  };
}

/** Endereço público do cadastro, usado no QR do cartaz. */
export function urlDaMatricula(origem: string, academiaSlug?: string | null): string {
  const base = `${origem.replace(/\/+$/, "")}/matricula`;
  return academiaSlug ? `${base}?a=${encodeURIComponent(academiaSlug)}` : base;
}
