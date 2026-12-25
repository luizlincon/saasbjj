// Server-only. A3 (P0): limpar must_change_password só com PROVA da troca.
// A nova senha chega aqui, é validada, trocada via auth.admin.updateUserById e só então a flag cai.
// Antes o cliente trocava (ou nem trocava) e chamava "confirmar" — quem tinha a provisória limpava sem trocar.
// A senha nunca é logada.
export function validarNovaSenha(novaSenha: string, cpfDoUsuario?: string | null): void {
  if (typeof novaSenha !== "string" || novaSenha.length < 8 || novaSenha.length > 72) {
    throw new Error("A senha precisa ter entre 8 e 72 caracteres.");
  }
  if (!/[A-Za-zÀ-ÿ]/.test(novaSenha) || !/\d/.test(novaSenha)) {
    throw new Error("A senha precisa ter letras e números.");
  }
  const digitos = novaSenha.replace(/\D/g, "");
  // CPF puro ou formatado (só dígitos e pontuação, 11 dígitos) nunca é senha.
  if (/^\d{11}$/.test(novaSenha) || (/^[\d.\-\s]+$/.test(novaSenha) && digitos.length === 11)) {
    throw new Error("Escolha uma senha diferente do seu CPF.");
  }
  const cpfDigitos = (cpfDoUsuario ?? "").replace(/\D/g, "");
  if (cpfDigitos.length === 11 && digitos === cpfDigitos && novaSenha.replace(/[\d.\-\s]/g, "") === "") {
    throw new Error("Escolha uma senha diferente do seu CPF.");
  }
}

type AdminTroca = {
  auth: { admin: { updateUserById: (id: string, attrs: { password: string }) => Promise<{ error: unknown }> } };
  from: (tabela: string) => any;
};

export async function trocarSenhaComProva(admin: AdminTroca, userId: string, novaSenha: string): Promise<{ ok: true }> {
  // CPF conhecido do usuário (se houver) para barrar senha = CPF mesmo formatada com letras? Não: só o
  // formato CPF acima; aqui confere igualdade de dígitos quando a senha é só o CPF com pontuação.
  let cpf: string | null = null;
  try {
    const { data } = await admin.from("people").select("cpf").eq("user_id", userId).maybeSingle();
    cpf = (data as { cpf?: string | null } | null)?.cpf ?? null;
  } catch {
    cpf = null; // sem CPF conhecido, a regra dos 11 dígitos continua valendo
  }
  validarNovaSenha(novaSenha, cpf);

  const { error: eAuth } = await admin.auth.admin.updateUserById(userId, { password: novaSenha });
  if (eAuth) throw eAuth instanceof Error ? eAuth : new Error("Não foi possível trocar a senha.");

  // Só depois da troca comprovada a flag cai. Se isto falhar, a flag fica e a pessoa repete a troca.
  const { error } = await admin.from("profiles").update({ must_change_password: false }).eq("id", userId);
  if (error) throw error;
  return { ok: true };
}
