import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Loader2, UserPlus } from "lucide-react";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useServerFn } from "@tanstack/react-start";
import { processAdminEnrollment } from "@/services/admin-enrollment.functions";
import { money, ageFrom, maskCPF, maskPhone } from "@/lib/format";
import { CYCLE_LABEL, type BillingCycle } from "@/lib/checkmat";

export const Route = createFileRoute("/_authenticated/_staff/matricula-nova")({
  head: () => ({
    meta: [{ title: "Nova Matrícula — Admin" }],
  }),

  component: AdminMatriculaPage,
});

const STEPS = ["Tipo", "Dados", "Plano", "Pagamento", "Confirmação"];

function AdminMatriculaPage() {
  const navigate = useNavigate();
  const processEnrollment = useServerFn(processAdminEnrollment);
  
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<"adulto" | "kids">("adulto");
  
  const [student, setStudent] = useState({ full_name: "", birth_date: "", cpf: "", phone: "", email: "" });
  const [guardian, setGuardian] = useState({ full_name: "", cpf: "", birth_date: "", phone: "", email: "" });
  
  const [planId, setPlanId] = useState<string>("");
  const [cycle, setCycle] = useState<BillingCycle>("mensal");
  const [dueDay, setDueDay] = useState(10);
  const [classIds, setClassIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>("dinheiro");
  const [notes, setNotes] = useState("");
  const [pixData, setPixData] = useState<{ qrCode: string; copyPaste: string } | null>(null);

  const { data: plans } = useQuery({
    queryKey: ["admin-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("plans")
        .select("id, name, plan_prices(cycle, monthly_amount)")
        .eq("active", true);
      if (error) throw error;
      return data;
    }
  });

  const selectedPlan = plans?.find(p => p.id === planId);
  const price = selectedPlan?.plan_prices?.find(pp => pp.cycle === cycle)?.monthly_amount ?? 0;

  const handleNext = () => setStep(s => s + 1);
  const handleBack = () => setStep(s => s - 1);

  const handleSubmit = async () => {
    setLoading(true);
    try {
      const result = await processEnrollment({
        data: {
          enrollmentType: type,
          student,
          guardian: type === "kids" ? guardian : undefined,
          planId,
          cycle,
          dueDay,
          classIds,
          paymentMethod: paymentMethod as any,
          notes
        }
      });


      if (result.success) {
        toast.success("Matrícula realizada com sucesso!");
        navigate({ to: "/alunos/$id", params: { id: result.studentId! } });
      } else {
        toast.error(result.error || "Erro ao processar matrícula");
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <PageHeader 
        title="Nova Matrícula" 
        description="Fluxo administrativo para cadastro de novos alunos e pagamentos presenciais."
      />

      <div className="mx-auto max-w-3xl py-8">
        <div className="mb-8 flex items-center justify-between">
          {STEPS.map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <div className={`flex h-8 w-8 items-center justify-center rounded-full border ${step >= i ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}>
                {step > i ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <span className={`text-sm hidden sm:inline ${step === i ? "font-bold" : "text-muted-foreground"}`}>{s}</span>
              {i < STEPS.length - 1 && <div className="h-px w-8 bg-border sm:w-12" />}
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{STEPS[step]}</CardTitle>
            <CardDescription>Preencha as informações necessárias para a matrícula.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {step === 0 && (
              <RadioGroup value={type} onValueChange={(v: any) => setType(v)} className="grid grid-cols-2 gap-4">
                <Label htmlFor="adulto" className={`flex cursor-pointer flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground ${type === "adulto" ? "border-primary" : ""}`}>
                  <RadioGroupItem value="adulto" id="adulto" className="sr-only" />
                  <UserPlus className="mb-3 h-6 w-6" />
                  <span className="font-semibold">Adulto</span>
                </Label>
                <Label htmlFor="kids" className={`flex cursor-pointer flex-col items-center justify-between rounded-md border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground ${type === "kids" ? "border-primary" : ""}`}>
                  <RadioGroupItem value="kids" id="kids" className="sr-only" />
                  <UserPlus className="mb-3 h-6 w-6" />
                  <span className="font-semibold">Kids</span>
                </Label>
              </RadioGroup>
            )}

            {step === 1 && (
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label>Nome Completo do Aluno</Label>
                  <Input value={student.full_name} onChange={e => setStudent({...student, full_name: e.target.value})} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Data de Nascimento</Label>
                    <Input type="date" value={student.birth_date} onChange={e => setStudent({...student, birth_date: e.target.value})} />
                  </div>
                  <div className="grid gap-2">
                    <Label>CPF</Label>
                    <Input value={student.cpf} onChange={e => setStudent({...student, cpf: maskCPF(e.target.value)})} maxLength={14} />
                  </div>
                </div>
                {type === "kids" && (
                  <>
                    <hr className="my-4" />
                    <Label className="text-lg font-bold text-primary">Dados do Responsável</Label>
                    <div className="grid gap-2">
                      <Label>Nome Completo</Label>
                      <Input value={guardian.full_name} onChange={e => setGuardian({...guardian, full_name: e.target.value})} />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <Label>CPF</Label>
                      <Input value={guardian.cpf} onChange={e => setGuardian({...guardian, cpf: maskCPF(e.target.value)})} maxLength={14} />
                    </div>
                  </>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label>Plano</Label>
                  <Select value={planId} onValueChange={setPlanId}>
                    <SelectTrigger><SelectValue placeholder="Selecione o plano" /></SelectTrigger>
                    <SelectContent>
                      {plans?.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="grid gap-2">
                    <Label>Ciclo</Label>
                    <Select value={cycle} onValueChange={(v: any) => setCycle(v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(CYCLE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Dia de Vencimento</Label>
                    <Select value={String(dueDay)} onValueChange={v => setDueDay(Number(v))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[5, 10, 15, 20].map(d => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid gap-4">
                <Label>Forma de Pagamento</Label>
                <RadioGroup value={paymentMethod} onValueChange={setPaymentMethod} className="grid grid-cols-2 gap-2">
                  <Label className={`flex items-center gap-2 rounded-md border p-3 ${paymentMethod === "dinheiro" ? "bg-accent" : ""}`}>
                    <RadioGroupItem value="dinheiro" /> Dinheiro
                  </Label>
                  <Label className={`flex items-center gap-2 rounded-md border p-3 ${paymentMethod === "debito" ? "bg-accent" : ""}`}>
                    <RadioGroupItem value="debito" /> Débito
                  </Label>
                  <Label className={`flex items-center gap-2 rounded-md border p-3 ${paymentMethod === "pix" ? "bg-accent" : ""}`}>
                    <RadioGroupItem value="pix" /> PIX (Asaas)
                  </Label>
                </RadioGroup>
                <div className="grid gap-2">
                  <Label>Observações</Label>
                  <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Opcional: Detalhes do pagamento..." />
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-4 rounded-lg bg-muted p-6">
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Aluno</span>
                  <span className="font-medium">{student.full_name}</span>
                </div>
                <div className="flex justify-between border-b pb-2">
                  <span className="text-muted-foreground">Plano</span>
                  <span className="font-medium">{selectedPlan?.name} ({CYCLE_LABEL[cycle]})</span>
                </div>
                <div className="flex justify-between text-lg font-bold">
                  <span>Total Inicial</span>
                  <span className="text-primary">{money(price + 80)}</span>
                </div>
                <p className="text-xs text-muted-foreground italic">Inclui taxa de matrícula de R$ 80,00.</p>
              </div>
            )}
          </CardContent>
          <CardContent className="flex justify-between pt-6 border-t">
            <Button variant="outline" onClick={handleBack} disabled={step === 0 || loading}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
            </Button>
            {step < STEPS.length - 1 ? (
              <Button onClick={handleNext}>
                Continuar <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            ) : (
              <Button onClick={handleSubmit} disabled={loading}>
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                Confirmar e Ativar
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
