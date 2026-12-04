import { useEffect, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import { lerSessaoDoAdmin, limparSessaoDoAdmin, sessaoDoAdminValida, type SessaoDoAdmin } from "@/lib/visao-aluno";

/**
 * O Admin master está dentro da conta de um aluno? Só vale se o item guardado é para o login ATUAL e está no prazo; qualquer
 * outro item (esquecido, de outro login, vencido) é apagado e nunca devolve poderes de admin. `verificado` fica `true` depois
 * da primeira conferência (a tela espera por ele antes de decidir coisas como a troca de senha forçada).
 */
export function useSessaoDoAdmin(): { sessao: SessaoDoAdmin | null; verificado: boolean } {
  const { user } = useAuth();
  const usuarioId = user?.id;
  const [estado, setEstado] = useState<{ sessao: SessaoDoAdmin | null; verificado: boolean }>({ sessao: null, verificado: false });

  useEffect(() => {
    // Sem usuário ainda (a autenticação está iniciando): não conclui nada e não apaga nada.
    if (!usuarioId) return;
    const guardada = lerSessaoDoAdmin();
    if (sessaoDoAdminValida(guardada, usuarioId)) {
      setEstado({ sessao: guardada, verificado: true });
      return;
    }
    if (guardada) limparSessaoDoAdmin();
    setEstado({ sessao: null, verificado: true });
  }, [usuarioId]);

  return estado;
}
