import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { UserPen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { maskPhone } from "@/lib/format";
import { editarCadastroAlunoFn } from "@/services/editar-cadastro.functions";

type Aluno = { id: string; full_name: string; phone: string | null; birth_date: string };

/** Ficha do aluno, só super admin: corrige nome, telefone e data de nascimento. */
export function EditarCadastroAluno({ aluno }: { aluno: Aluno }) {
  const qc = useQueryClient();
  const salvarFn = useServerFn(editarCadastroAlunoFn);
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [nascimento, setNascimento] = useState("");

  const salvar = useMutation({
    mutationFn: () => salvarFn({ data: { studentId: aluno.id, nome, telefone, nascimento } }),
    onSuccess: () => {
      toast.success("Cadastro atualizado.");
      setAberto(false);
      void qc.invalidateQueries({ queryKey: ["student", aluno.id] });
      void qc.invalidateQueries({ queryKey: ["alunos"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function abrir() {
    setNome(aluno.full_name);
    setTelefone(aluno.phone ? maskPhone(aluno.phone) : "");
    setNascimento(aluno.birth_date ?? "");
    setAberto(true);
  }

  return (
    <>
      <Button type="button" size="sm" variant="outline" onClick={abrir}>
        <UserPen className="mr-2 h-4 w-4" /> Editar cadastro
      </Button>
      <Dialog open={aberto} onOpenChange={(o) => { if (!salvar.isPending) setAberto(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Editar cadastro</DialogTitle>
            <DialogDescription>Corrige os dados do aluno. O CPF e o e-mail de acesso não mudam por aqui.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label htmlFor="cad-nome">Nome completo</Label>
              <Input id="cad-nome" value={nome} maxLength={120} onChange={(e) => setNome(e.target.value)} autoFocus />
            </div>
            <div>
              <Label htmlFor="cad-tel">Telefone (WhatsApp)</Label>
              <Input id="cad-tel" inputMode="tel" value={telefone} onChange={(e) => setTelefone(maskPhone(e.target.value))} placeholder="(61) 99999-9999" />
            </div>
            <div>
              <Label htmlFor="cad-nasc">Data de nascimento</Label>
              <Input id="cad-nasc" type="date" value={nascimento} onChange={(e) => setNascimento(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={salvar.isPending} onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="button" disabled={salvar.isPending} onClick={() => salvar.mutate()}>{salvar.isPending ? "Salvando…" : "Salvar"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
