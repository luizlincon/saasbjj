import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { WEEKDAYS } from "@/lib/checkmat";
import { erroDaTurma, linhaDaTurma, type FaixaDeIdade, type TurmaForm } from "@/lib/turma";

/** Criar (sem `id`) ou editar uma turma. A RLS só deixa a administração gravar. */
export function TurmaDialog({
  id,
  inicial,
  professores,
  onClose,
}: {
  id?: string | undefined;
  inicial: TurmaForm;
  professores: { id: string | null; full_name: string | null }[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [f, setF] = useState<TurmaForm>(inicial);

  const salvar = useMutation({
    mutationFn: async () => {
      const linha = linhaDaTurma(f);
      const { error } = id
        ? await supabase.from("classes").update(linha).eq("id", id)
        : await supabase.from("classes").insert(linha);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(id ? "Turma atualizada." : "Turma criada.");
      void qc.invalidateQueries({ queryKey: ["classes"] });
      onClose();
    },
    onError: (e: Error) => toast.error(`Não foi possível salvar a turma: ${e.message}`),
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const erro = erroDaTurma(f);
    if (erro) toast.error(erro);
    else salvar.mutate();
  };

  const alternarDia = (dia: number) =>
    setF((v) => ({
      ...v,
      weekdays: v.weekdays.includes(dia)
        ? v.weekdays.filter((d) => d !== dia)
        : [...v.weekdays, dia],
    }));

  const campoSelect = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";

  return (
    <Dialog open onOpenChange={(aberto) => !aberto && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{id ? "Editar turma" : "Nova turma"}</DialogTitle>
          <DialogDescription>
            Aparece na chamada, na matrícula online e na aula experimental.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={enviar} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="turma-nome">Nome</Label>
            <Input
              id="turma-nome"
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
              placeholder="Jiu-Jitsu Adulto"
            />
          </div>

          <fieldset className="space-y-1.5">
            <legend className="text-sm font-medium">Dias da semana</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((d) => (
                <Button
                  key={d.value}
                  type="button"
                  size="sm"
                  variant={f.weekdays.includes(d.value) ? "default" : "outline"}
                  aria-pressed={f.weekdays.includes(d.value)}
                  onClick={() => alternarDia(d.value)}
                >
                  {d.short}
                </Button>
              ))}
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="turma-inicio">Início</Label>
              <Input
                id="turma-inicio"
                type="time"
                value={f.start_time}
                onChange={(e) => setF({ ...f, start_time: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="turma-fim">Término (opcional)</Label>
              <Input
                id="turma-fim"
                type="time"
                value={f.end_time}
                onChange={(e) => setF({ ...f, end_time: e.target.value })}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="turma-publico">Público</Label>
              <select
                id="turma-publico"
                className={campoSelect}
                value={f.age_group}
                onChange={(e) => setF({ ...f, age_group: e.target.value as FaixaDeIdade })}
              >
                <option value="adult">Adulto</option>
                <option value="kids">Kids</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="turma-professor">Professor (opcional)</Label>
              <select
                id="turma-professor"
                className={campoSelect}
                value={f.teacher_id}
                onChange={(e) => setF({ ...f, teacher_id: e.target.value })}
              >
                <option value="">Sem professor</option>
                {professores.map((p) =>
                  p.id ? (
                    <option key={p.id} value={p.id}>
                      {p.full_name}
                    </option>
                  ) : null,
                )}
              </select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={f.active}
              onChange={(e) => setF({ ...f, active: e.target.checked })}
            />
            Turma ativa
          </label>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? "Salvando…" : "Salvar turma"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
