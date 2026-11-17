import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Loader2, Users } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { gerarAcessosDoLoteFn, matricularEmMassaFn } from "@/services/matricula-massa.functions";
import { salvarFotoAlunoFn } from "@/services/aluno-foto.functions";
import { fotoDoArquivo } from "@/lib/foto-arquivo";
import { brtParts } from "@/lib/brt";
import { CYCLE_LABEL, type BillingCycle } from "@/lib/checkmat";
import { MAX_LINHAS_MASSA, casarFoto, lerLista, vencimentoDeDezembro } from "@/lib/matricula-massa";

export const Route = createFileRoute("/_authenticated/_staff/matricula-massa")({
  head: () => ({ meta: [{ title: "Matrícula em massa — Admin" }] }),
  component: MatriculaMassaPage,
});

const EXEMPLO = `nome; nascimento; cpf; telefone; email; dia do vencimento; responsável; cpf resp.; tel. resp.; email resp.
Maria Souza Lima; 14/03/1992; 123.456.789-09; (11) 98888-7777; maria@email.com; 20
Pedro Souza Lima; 02/09/2015; ; ; ; 10; Ana Souza Lima; 987.654.321-00; (11) 97777-6666; ana@email.com`;

/** Identidade da foto: o CPF (ou o nome, se não houver) e não a linha, que muda quando a lista é editada. */
const chaveFoto = (l: { cpf: string; nome: string }) => l.cpf || l.nome;

type Resultado = { linha: number; nome: string; ok: boolean; erro?: string; aviso?: string; vencimento?: string; studentId?: string };

function MatriculaMassaPage() {
  const enviar = useServerFn(matricularEmMassaFn);
  const salvarFoto = useServerFn(salvarFotoAlunoFn);
  const gerarAcessos = useServerFn(gerarAcessosDoLoteFn);
  const [gerando, setGerando] = useState(false);
  const acessos = async () => {
    setGerando(true);
    try {
      const r = await gerarAcessos();
      toast[r.falhas.length ? "warning" : "success"](`Acessos: ${r.criados} criados, ${r.existentes} já existiam, ${r.falhas.length} com problema (sem e-mail, sem CPF ou e-mail já usado).`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui gerar os acessos.");
    } finally {
      setGerando(false);
    }
  };
  // Fotos já reduzidas (JPEG 320 px) por número de linha da lista; só sobem depois do cadastro.
  const [fotos, setFotos] = useState<Record<string, string>>({});
  const [semPar, setSemPar] = useState<string[]>([]);
  const [texto, setTexto] = useState("");
  const [planId, setPlanId] = useState("");
  const [cycle, setCycle] = useState<BillingCycle>("mensal");
  const [metodo, setMetodo] = useState<"dinheiro" | "debito" | "transferencia" | "pix">("dinheiro");
  const [turmas, setTurmas] = useState<string[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [resultados, setResultados] = useState<Resultado[] | null>(null);

  const { data: planos } = useQuery({
    queryKey: ["massa-planos"],
    queryFn: async () => {
      const { data, error } = await supabase.from("plans").select("id, name, active").order("sort_order");
      if (error) throw error;
      return data;
    },
  });
  const { data: listaTurmas } = useQuery({
    queryKey: ["massa-turmas"],
    queryFn: async () => {
      const { data, error } = await supabase.from("classes").select("id, name").eq("active", true).order("name");
      if (error) throw error;
      return data;
    },
  });

  const hoje = brtParts(new Date()).todayISO;
  const lista = useMemo(() => lerLista(texto, hoje), [texto, hoje]);
  const excedeu = lista.validas.length + lista.invalidas.length > MAX_LINHAS_MASSA;
  const pronto = !!planId && lista.validas.length > 0 && !excedeu && !carregando;

  const anexar = async (arquivos: FileList | null, linhaFixa?: number) => {
    if (!arquivos) return;
    const novas: Record<string, string> = {};
    const sem: string[] = [];
    for (const a of Array.from(arquivos)) {
      const linha = linhaFixa ?? casarFoto(a.name, lista.validas);
      const alvo = lista.validas.find((l) => l.linha === linha);
      if (!alvo) { sem.push(a.name); continue; }
      try { novas[chaveFoto(alvo)] = await fotoDoArquivo(a); } catch { sem.push(`${a.name} (imagem inválida)`); }
    }
    setFotos((f) => ({ ...f, ...novas }));
    setSemPar(sem);
    if (Object.keys(novas).length) toast.success(`${Object.keys(novas).length} foto(s) anexada(s).`);
  };

  const cadastrar = async () => {
    if (!pronto) return;
    setCarregando(true);
    try {
      const linhas = lista.validas.map((l) => ({
        linha: l.linha,
        campos: [l.nome, l.nascimento, l.cpf, l.telefone, l.email, String(l.diaVencimento), ...(l.responsavel ? [l.responsavel.nome, l.responsavel.cpf, l.responsavel.telefone, l.responsavel.email] : [])],
      }));
      const r = await enviar({ data: { planId, cycle, classIds: turmas, paymentMethod: metodo, linhas } });
      const feitos = r.resultados as Resultado[];
      // Fotos: uma por vez, depois do cadastro (o aluno já existe). Falha de foto nunca desfaz a matrícula.
      for (const x of feitos) {
        const alvo = lista.validas.find((l) => l.linha === x.linha);
        const foto = alvo ? fotos[chaveFoto(alvo)] : undefined;
        if (!x.ok || !x.studentId || !foto) continue;
        try { await salvarFoto({ data: { studentId: x.studentId, foto } }); }
        catch { x.aviso = `${x.aviso ? x.aviso + " " : ""}Foto não salva: envie de novo pela ficha do aluno.`; }
      }
      setResultados(feitos);
      const ok = r.resultados.filter((x) => x.ok).length;
      toast[ok === r.resultados.length ? "success" : "warning"](`${ok} de ${r.resultados.length} cadastrados.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não consegui cadastrar agora. Nada foi perdido: tente de novo.");
    } finally {
      setCarregando(false);
    }
  };

  const falhas = (resultados ?? []).filter((r) => !r.ok);

  return (
    <AppShell>
      <PageHeader title="Matrícula em massa" description="Cadastro interno de vários alunos de uma vez. Sem taxa de matrícula; todas as cobranças vencem em dezembro." />
      <div className="mx-auto max-w-4xl space-y-6 py-6">
        <Card>
          <CardHeader>
            <CardTitle>1. Lista de alunos</CardTitle>
            <CardDescription>
              Uma linha por aluno, separada por ponto e vírgula ou colada direto da planilha. Menor de 18 anos precisa do responsável. Até {MAX_LINHAS_MASSA} por vez.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea rows={10} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={EXEMPLO} className="font-mono text-xs" />
            {texto.trim() && (
              <p className="text-sm">
                <span className="font-medium text-emerald-600">{lista.validas.length} prontos</span>
                {lista.invalidas.length > 0 && <span className="ml-3 font-medium text-destructive">{lista.invalidas.length} com erro</span>}
                {excedeu && <span className="ml-3 text-destructive">Máximo de {MAX_LINHAS_MASSA} linhas por vez.</span>}
              </p>
            )}
            {lista.validas.length > 0 && (
              <div className="space-y-2 rounded-md border p-3">
                <Label>Fotos (opcional)</Label>
                <p className="text-xs text-muted-foreground">
                  Escolha várias de uma vez: o nome do arquivo precisa ser o CPF (só números) ou o nome completo do aluno, ex.: <b>52998224725.jpg</b> ou <b>Maria Souza Lima.jpg</b>. Ou anexe uma a uma na lista abaixo.
                </p>
                <input type="file" accept="image/*" multiple onChange={(e) => { void anexar(e.target.files); e.target.value = ""; }} className="text-sm" />
                {semPar.length > 0 && <p className="text-xs text-destructive">Sem aluno correspondente: {semPar.join(", ")}</p>}
                <ul className="divide-y text-sm">
                  {lista.validas.map((l) => (
                    <li key={l.linha} className="flex items-center gap-3 py-1.5">
                      {fotos[chaveFoto(l)] ? <img src={fotos[chaveFoto(l)]} alt="" className="h-9 w-9 rounded-full object-cover" /> : <span className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-[10px] text-muted-foreground">sem foto</span>}
                      <span className="min-w-0 flex-1 truncate">{l.nome}</span>
                      <label className="cursor-pointer text-xs underline">
                        {fotos[chaveFoto(l)] ? "trocar" : "anexar"}
                        <input type="file" accept="image/*" className="hidden" onChange={(e) => { void anexar(e.target.files, l.linha); e.target.value = ""; }} />
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {lista.invalidas.length > 0 && (
              <ul className="space-y-1 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-xs">
                {lista.invalidas.map((i) => (
                  <li key={i.linha}>
                    <b>Linha {i.linha}:</b> {i.erro} <span className="text-muted-foreground">({i.texto})</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>2. Plano e pagamento (valem para toda a lista)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label>Plano</Label>
              <Select value={planId} onValueChange={setPlanId}>
                <SelectTrigger><SelectValue placeholder="Selecione o plano" /></SelectTrigger>
                <SelectContent>{planos?.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}{p.active ? "" : " (oculto dos clientes)"}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Ciclo</Label>
              <Select value={cycle} onValueChange={(v) => setCycle(v as BillingCycle)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(CYCLE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Forma de pagamento</Label>
              <Select value={metodo} onValueChange={(v) => setMetodo(v as typeof metodo)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="dinheiro">Dinheiro</SelectItem>
                  <SelectItem value="debito">Débito</SelectItem>
                  <SelectItem value="transferencia">Transferência</SelectItem>
                  <SelectItem value="pix">PIX (gera a cobrança no Asaas)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label>Turmas (opcional)</Label>
              <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border p-2 text-sm">
                {(listaTurmas ?? []).map((t) => (
                  <label key={t.id} className="flex items-center gap-2">
                    <input type="checkbox" checked={turmas.includes(t.id)} onChange={(e) => setTurmas((a) => (e.target.checked ? [...a, t.id] : a.filter((x) => x !== t.id)))} />
                    {t.name}
                  </label>
                ))}
                {(listaTurmas ?? []).length === 0 && <span className="text-muted-foreground">Nenhuma turma ativa.</span>}
              </div>
            </div>
            <p className="rounded-md bg-muted/40 p-3 text-xs sm:col-span-2">
              Sem taxa de matrícula. O dia de vencimento de cada aluno vai para dezembro (ex.: dia 20 → {vencimentoDeDezembro(20, hoje).split("-").reverse().join("/")}). Os alunos entram como ativos, com a mensalidade de dezembro em aberto.
            </p>
          </CardContent>
        </Card>

        <Button onClick={cadastrar} disabled={!pronto} size="lg">
          {carregando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Users className="mr-2 h-4 w-4" />}
          Cadastrar {lista.validas.length || ""} {lista.validas.length === 1 ? "aluno" : "alunos"}
        </Button>

        <div className="rounded-md border p-3 text-sm">
          <p className="mb-2 text-muted-foreground">
            Cada aluno cadastrado aqui já recebe o acesso: login = e-mail, senha inicial = CPF só com números (menores: e-mail e CPF do responsável), com troca de senha no 1º acesso. Para quem foi cadastrado antes disso, gere abaixo.
          </p>
          <Button variant="outline" onClick={acessos} disabled={gerando}>
            {gerando && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Gerar acessos pendentes do lote
          </Button>
        </div>

        {resultados && (
          <Card>
            <CardHeader>
              <CardTitle>Resultado</CardTitle>
              <CardDescription>
                {resultados.filter((r) => r.ok).length} cadastrados, {falhas.length} com problema. Corrija só as linhas com erro e envie de novo: quem já foi cadastrado é recusado, nunca duplicado.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-1 text-sm">
              {resultados.map((r) => (
                <div key={r.linha} className={r.ok ? "" : "text-destructive"}>
                  <b>Linha {r.linha}</b> · {r.nome}: {r.ok ? `ok${r.vencimento ? `, 1ª cobrança em ${r.vencimento.split("-").reverse().join("/")}` : ""}` : r.erro}
                  {r.aviso && <span className="ml-2 text-amber-600">{r.aviso}</span>}
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
