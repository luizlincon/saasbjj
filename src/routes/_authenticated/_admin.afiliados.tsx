import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState, type FormEvent } from "react";
import { Check, Copy, Link2, Pencil, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/hooks/useAuth";
import { linkDoAfiliado, linkDoConvite, linkDoPainel, PERCENTUAL_PADRAO, ROTULO_STATUS, type StatusIndicacao, type TipoChavePix } from "@/lib/afiliados";
import { dateBR, hojeISO, money } from "@/lib/format";
import {
  atualizarAfiliadoFn,
  cancelarIndicacaoFn,
  criarAfiliadoFn,
  criarConviteFn,
  decidirCadastroFn,
  definirAfiliadoAtivoFn,
  indicacoesDoAfiliadoFn,
  listarAfiliadosFn,
  pagarComissoesFn,
  revogarConviteFn,
} from "@/services/afiliados.functions";

export const Route = createFileRoute("/_authenticated/_admin/afiliados")({
  head: () => ({
    meta: [
      { title: "Afiliados — FlowFight Academy" },
      { name: "description", content: "Programa de afiliados: links, indicações e comissões." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AfiliadosPage,
});

const TOM: Record<StatusIndicacao, Tone> = { aguardando: "muted", liberada: "warning", paga: "success", cancelada: "muted", revisar: "danger" };
const VAZIO = { nome: "", cpf: "", telefone: "", email: "", pixTipo: "EMAIL" as TipoChavePix, pixChave: "", percentual: String(PERCENTUAL_PADRAO), observacao: "", codigo: "" };
const mensagem = (e: unknown, padrao: string) => (e instanceof Error && e.message && !/^Acesso negado/.test(e.message) ? e.message : padrao);

function AfiliadosPage() {
  const { isAdminMaster } = useAuth();
  const qc = useQueryClient();
  const listar = useServerFn(listarAfiliadosFn);
  const criar = useServerFn(criarAfiliadoFn);
  const atualizar = useServerFn(atualizarAfiliadoFn);
  const alternar = useServerFn(definirAfiliadoAtivoFn);
  const [aberto, setAberto] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [f, setF] = useState(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [expandido, setExpandido] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({ queryKey: ["afiliados"], queryFn: () => listar() });
  const recarregar = () => void qc.invalidateQueries({ queryKey: ["afiliados"] });

  const abrirNovo = () => {
    setEditando(null);
    setF(VAZIO);
    setAberto(true);
  };

  const abrirEdicao = (a: NonNullable<typeof data>["afiliados"][number]) => {
    setEditando(a.id);
    setF({ nome: a.nome, cpf: a.cpf, telefone: a.telefone ?? "", email: a.email ?? "", pixTipo: (a.pixTipo as TipoChavePix) ?? "EMAIL", pixChave: a.pixChave ?? "", percentual: String(a.percentual), observacao: a.observacao ?? "", codigo: a.codigo });
    setAberto(true);
  };

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const percentual = Number(f.percentual.replace(",", "."));
    if (!(percentual > 0 && percentual <= 100)) return void toast.error("O percentual precisa ficar entre 0 e 100.");
    const comum = {
      nome: f.nome,
      cpf: f.cpf,
      telefone: f.telefone || null,
      email: f.email || null,
      pixTipo: f.pixChave.trim() ? f.pixTipo : null,
      pixChave: f.pixChave || null,
      percentual,
      observacao: f.observacao || null,
    };
    setSalvando(true);
    try {
      if (editando) {
        await atualizar({ data: { id: editando, ...comum } });
        toast.success("Afiliado atualizado. O percentual novo vale só para indicações futuras.");
      } else {
        const r = await criar({ data: { ...comum, ...(f.codigo.trim() ? { codigo: f.codigo } : {}) } });
        toast.success(`Afiliado criado. Código: ${r.codigo}`);
      }
      setAberto(false);
      setEditando(null);
      setF(VAZIO);
      recarregar();
    } catch (err) {
      toast.error(mensagem(err, "Não consegui salvar o afiliado."));
    } finally {
      setSalvando(false);
    }
  };

  const copiar = async (link: string) => {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não consegui copiar. Selecione o link e copie à mão.");
    }
  };

  // Convite: a administração gera um link de uso único e envia à pessoa; ela mesma preenche o cadastro e a administração aprova.
  const convidar = useServerFn(criarConviteFn);
  const revogar = useServerFn(revogarConviteFn);
  const decidir = useServerFn(decidirCadastroFn);
  const [notaConvite, setNotaConvite] = useState("");
  const [gerando, setGerando] = useState(false);
  const [conviteMultiuso, setConviteMultiuso] = useState(false);
  const gerarConvite = async () => {
    if (gerando) return;
    setGerando(true);
    try {
      const r = await convidar({ data: { nota: notaConvite.trim() || null, multiuso: conviteMultiuso } });
      setNotaConvite("");
      recarregar();
      const link = linkDoConvite(data?.site ?? window.location.origin, r.token);
      await copiar(link);
    } catch (err) {
      toast.error(mensagem(err, "Não consegui gerar o convite."));
    } finally {
      setGerando(false);
    }
  };
  const aprovar = async (id: string, nome: string) => {
    if (!window.confirm(`Aprovar ${nome}? O link de indicação dele(a) passa a valer na hora.`)) return;
    try {
      await decidir({ data: { id, decisao: "aprovar" } });
      toast.success("Afiliado aprovado.");
      recarregar();
    } catch (err) {
      toast.error(mensagem(err, "Não consegui aprovar."));
      recarregar();
    }
  };
  const recusar = async (id: string, nome: string) => {
    const motivo = window.prompt(`Recusar ${nome}? Explique o motivo (a pessoa vê no painel dela):`);
    if (!motivo || motivo.trim().length < 3) return;
    try {
      await decidir({ data: { id, decisao: "recusar", motivo } });
      toast.success("Cadastro recusado.");
      recarregar();
    } catch (err) {
      toast.error(mensagem(err, "Não consegui recusar."));
      recarregar();
    }
  };

  return (
    <AppShell>
      <PageHeader
        title="Afiliados"
        description="Cada afiliado tem um link. Quando uma pessoa NOVA se matricula por ele e paga a 1ª mensalidade, a comissão fica liberada para você pagar por Pix. A taxa de matrícula não entra na conta."
        action={
          <Button onClick={abrirNovo}>
            <Plus className="mr-2 h-4 w-4" /> Novo afiliado
          </Button>
        }
      />

      <div className="mb-6 space-y-3 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[14rem] flex-1 space-y-1">
            <Label htmlFor="convite-nota">Convidar alguém para ser afiliado</Label>
            <Input id="convite-nota" value={notaConvite} onChange={(e) => setNotaConvite(e.target.value)} maxLength={120} placeholder="Para quem é? (opcional, só você vê)" />
          </div>
          <Button onClick={() => void gerarConvite()} disabled={gerando}>
            <Link2 className="mr-2 h-4 w-4" /> {gerando ? "Gerando…" : "Gerar e copiar convite"}
          </Button>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={conviteMultiuso} onChange={(e) => setConviteMultiuso(e.target.checked)} className="h-4 w-4" />
          Link para várias pessoas (cada uma ganha o próprio código)
        </label>
        <p className="text-xs text-muted-foreground">
          {conviteMultiuso
            ? "O mesmo link serve a todos e vale 30 dias: cada pessoa se cadastra e ganha o próprio código."
            : "O link é de uso único e vale 14 dias."}{" "}
          Não precisa ser aluno. O cadastro só vale depois que o super admin aprovar aqui embaixo.
        </p>
        {(data?.convites ?? []).length > 0 && (
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {data!.convites.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className="min-w-0 truncate">
                  {c.nota || "Convite sem nome"} {c.multiuso && <span className="rounded bg-muted px-1.5 py-0.5 text-xs">várias pessoas</span>} <span className="text-xs text-muted-foreground">· vence em {dateBR(c.expiraEm.slice(0, 10))}</span>
                </span>
                <span className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => void copiar(linkDoConvite(data!.site, c.token))}>
                    <Copy className="mr-1.5 h-3.5 w-3.5" /> Copiar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (window.confirm("Cancelar este convite? O link deixa de funcionar.")) void revogar({ data: { id: c.id } }).then(recarregar).catch((e) => toast.error(mensagem(e, "Não consegui cancelar.")));
                    }}
                  >
                    Cancelar
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {aberto && (
        <form onSubmit={salvar} className="mb-8 grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="af-nome">Nome</Label>
            <Input id="af-nome" value={f.nome} onChange={(e) => setF({ ...f, nome: e.target.value })} maxLength={120} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-cpf">CPF</Label>
            <Input id="af-cpf" inputMode="numeric" value={f.cpf} onChange={(e) => setF({ ...f, cpf: e.target.value })} placeholder="Só números" required />
            <p className="text-xs text-muted-foreground">Serve para barrar a auto-indicação (o afiliado não ganha com a própria matrícula nem a da família).</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-tel">WhatsApp (opcional)</Label>
            <Input id="af-tel" inputMode="tel" value={f.telefone} onChange={(e) => setF({ ...f, telefone: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-email">E-mail (opcional)</Label>
            <Input id="af-email" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-pix-tipo">Tipo da chave Pix</Label>
            <select id="af-pix-tipo" value={f.pixTipo} onChange={(e) => setF({ ...f, pixTipo: e.target.value as TipoChavePix })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm">
              <option value="EMAIL">E-mail</option>
              <option value="CPF">CPF</option>
              <option value="CNPJ">CNPJ</option>
              <option value="PHONE">Telefone</option>
              <option value="EVP">Chave aleatória</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-pix">Chave Pix (opcional agora)</Label>
            <Input id="af-pix" value={f.pixChave} onChange={(e) => setF({ ...f, pixChave: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-pct">Comissão (%)</Label>
            <Input id="af-pct" inputMode="decimal" value={f.percentual} onChange={(e) => setF({ ...f, percentual: e.target.value })} />
            <p className="text-xs text-muted-foreground">Mudar vale só para indicações futuras; as já feitas guardam o percentual da época.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="af-codigo">Código do link {editando ? "(não muda)" : "(opcional)"}</Label>
            <Input id="af-codigo" value={f.codigo} disabled={!!editando} onChange={(e) => setF({ ...f, codigo: e.target.value.toUpperCase() })} placeholder="Deixe em branco para gerar" maxLength={12} autoComplete="off" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="af-obs">Anotação interna (opcional)</Label>
            <Input id="af-obs" value={f.observacao} onChange={(e) => setF({ ...f, observacao: e.target.value })} maxLength={300} />
          </div>
          <div className="flex gap-3 sm:col-span-2">
            <Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : editando ? "Salvar" : "Criar afiliado"}</Button>
            <Button type="button" variant="outline" onClick={() => { setAberto(false); setEditando(null); }}>Cancelar</Button>
          </div>
        </form>
      )}

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : error ? (
        <EmptyState title="Não consegui carregar os afiliados" description={mensagem(error, "Tente de novo em instantes.")} />
      ) : data && !data.disponivel ? (
        <EmptyState title="O programa ainda não foi ativado" description="Aplique a migration 20261209100000_afiliados no banco para liberar esta tela." />
      ) : data && data.afiliados.length > 0 ? (
        <div className="space-y-3">
          {data.afiliados.map((a) => {
            const link = linkDoAfiliado(data.site, a.codigo);
            return (
              <div key={a.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-semibold">{a.nome}</span>
                      {a.situacao === "pendente" ? (
                        <StatusPill tone="warning">Aguardando aprovação</StatusPill>
                      ) : a.situacao === "recusado" ? (
                        <StatusPill tone="danger">Recusado</StatusPill>
                      ) : (
                        <StatusPill tone={a.ativo ? "success" : "muted"}>{a.ativo ? "Ativo" : "Pausado"}</StatusPill>
                      )}
                      {a.origem === "convite" && <span className="text-xs text-muted-foreground">cadastro por convite</span>}
                      <span className="text-xs text-muted-foreground">{a.percentual}% · código {a.codigo}</span>
                    </div>
                    <p className="mt-1 break-all text-sm text-muted-foreground">{link}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.pixChave ? `Pix (${a.pixTipo}): ${a.pixChave}` : "Sem chave Pix cadastrada"}
                      {a.telefone ? ` · ${a.telefone}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {a.situacao === "pendente" ? (
                      isAdminMaster ? (
                        <>
                          <Button size="sm" onClick={() => void aprovar(a.id, a.nome)}>
                            <Check className="mr-1.5 h-3.5 w-3.5" /> Aprovar
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => void recusar(a.id, a.nome)}>
                            <X className="mr-1.5 h-3.5 w-3.5" /> Recusar
                          </Button>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground">Só o super admin aprova</span>
                      )
                    ) : a.situacao === "aprovado" ? (
                      <label className="flex items-center gap-2 text-sm text-muted-foreground">
                        Ativo
                        <Switch
                          checked={a.ativo}
                          aria-label={`Ativar ${a.nome}`}
                          onCheckedChange={(v) => void alternar({ data: { id: a.id, ativo: v } }).then(recarregar).catch((e) => toast.error(mensagem(e, "Não consegui alterar.")))}
                        />
                      </label>
                    ) : null}
                    {a.situacao === "aprovado" && (
                      <Button variant="outline" size="sm" onClick={() => void copiar(link)}>
                        <Copy className="mr-1.5 h-3.5 w-3.5" /> Copiar link
                      </Button>
                    )}
                    {a.tokenPainel && (
                      <Button variant="outline" size="sm" onClick={() => void copiar(linkDoPainel(data.site, a.tokenPainel!))}>
                        <Copy className="mr-1.5 h-3.5 w-3.5" /> Link do painel
                      </Button>
                    )}
                    <Button variant="outline" size="icon" aria-label={`Editar ${a.nome}`} onClick={() => abrirEdicao(a)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
                {a.motivoRecusa && <p className="mt-2 text-xs text-muted-foreground">Motivo da recusa: {a.motivoRecusa}</p>}
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4 lg:grid-cols-7">
                  <Numero rotulo="Pessoas que clicaram" valor={String(a.cliques.pessoas)} />
                  <Numero rotulo="Indicados" valor={String(a.resumo.indicados)} />
                  <Numero rotulo="Compraram" valor={String(a.resumo.compraram)} />
                  <Numero rotulo="Aguardando 1º pgto" valor={String(a.resumo.aguardando)} />
                  <Numero rotulo="A pagar" valor={money(a.resumo.aPagar)} destaque={a.resumo.aPagar > 0} />
                  <Numero rotulo="Já pago" valor={money(a.resumo.pago)} />
                  <Numero rotulo="Revisar" valor={String(a.resumo.revisar)} destaque={a.resumo.revisar > 0} />
                </dl>
                <Button variant="ghost" size="sm" className="mt-2" onClick={() => setExpandido(expandido === a.id ? null : a.id)}>
                  {expandido === a.id ? "Esconder indicações" : "Ver indicações e pagar"}
                </Button>
                {expandido === a.id && <Indicacoes afiliadoId={a.id} nome={a.nome} pix={a.pixChave} aoMudar={recarregar} />}
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState title="Nenhum afiliado ainda" description="Crie o primeiro: ele ganha um link, e cada pessoa nova que se matricular por ele (e pagar) gera comissão." />
      )}
    </AppShell>
  );
}

function Numero({ rotulo, valor, destaque }: { rotulo: string; valor: string; destaque?: boolean }) {
  return (
    <div className="rounded-lg border border-border bg-background/60 px-3 py-2">
      <dt className="text-xs text-muted-foreground">{rotulo}</dt>
      <dd className={destaque ? "font-semibold text-foreground" : "text-foreground"}>{valor}</dd>
    </div>
  );
}

function Indicacoes({ afiliadoId, nome, pix, aoMudar }: { afiliadoId: string; nome: string; pix: string | null; aoMudar: () => void }) {
  const qc = useQueryClient();
  const buscar = useServerFn(indicacoesDoAfiliadoFn);
  const pagar = useServerFn(pagarComissoesFn);
  const cancelar = useServerFn(cancelarIndicacaoFn);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [pagoEm, setPagoEm] = useState(hojeISO());
  const [obs, setObs] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const { data, isLoading } = useQuery({ queryKey: ["afiliado-indicacoes", afiliadoId], queryFn: () => buscar({ data: { afiliadoId } }) });
  const recarregar = () => {
    void qc.invalidateQueries({ queryKey: ["afiliado-indicacoes", afiliadoId] });
    aoMudar();
  };

  const liberadas = (data ?? []).filter((i) => i.status === "liberada");
  const totalMarcado = liberadas.filter((i) => marcadas.has(i.id)).reduce((s, i) => s + Math.round((i.valorComissao ?? 0) * 100), 0) / 100;

  const alternar = (id: string) =>
    setMarcadas((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const marcarComoPago = async () => {
    const ids = liberadas.filter((i) => marcadas.has(i.id)).map((i) => i.id);
    if (ids.length === 0) return;
    if (!window.confirm(`Confirmar que você JÁ pagou ${money(totalMarcado)} a ${nome}${pix ? ` (Pix ${pix})` : ""}? O sistema não envia o Pix: só registra a baixa.`)) return;
    setOcupado(true);
    try {
      const r = await pagar({ data: { afiliadoId, indicacaoIds: ids, pagoEm, ...(obs.trim() ? { observacao: obs.trim() } : {}) } });
      toast.success(`Baixa registrada: ${money(r.valor)} (${r.quantidade}).`);
      setMarcadas(new Set());
      setObs("");
      recarregar();
    } catch (e) {
      toast.error(mensagem(e, "Não consegui registrar o pagamento."));
      recarregar();
    } finally {
      setOcupado(false);
    }
  };

  const cancelarUma = async (id: string, aluno: string) => {
    const motivo = window.prompt(`Cancelar a indicação de ${aluno}? Explique o motivo (fica registrado):`);
    if (!motivo || motivo.trim().length < 3) return;
    try {
      await cancelar({ data: { id, motivo } });
      recarregar();
    } catch (e) {
      toast.error(mensagem(e, "Não consegui cancelar."));
    }
  };

  if (isLoading) return <Skeleton className="mt-3 h-24" />;
  if (!data || data.length === 0) return <p className="mt-3 text-sm text-muted-foreground">Ninguém se matriculou por este link ainda.</p>;

  return (
    <div className="mt-3 space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-sm">
          <thead className="bg-background/60 text-left text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className="px-3 py-2" />
              <th className="px-3 py-2">Aluno</th>
              <th className="px-3 py-2">Situação</th>
              <th className="px-3 py-2">Base</th>
              <th className="px-3 py-2">Comissão</th>
              <th className="px-3 py-2">Indicado em</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.map((i) => (
              <tr key={i.id}>
                <td className="px-3 py-2">
                  {i.status === "liberada" && <input type="checkbox" aria-label={`Marcar ${i.aluno}`} checked={marcadas.has(i.id)} onChange={() => alternar(i.id)} className="h-4 w-4" />}
                </td>
                <td className="px-3 py-2">{i.aluno}</td>
                <td className="px-3 py-2">
                  <StatusPill tone={TOM[i.status]}>{ROTULO_STATUS[i.status]}</StatusPill>
                  {i.motivo && <div className="mt-0.5 text-xs text-muted-foreground">{i.motivo}</div>}
                </td>
                <td className="px-3 py-2">{i.base === null ? "—" : money(i.base)}</td>
                <td className="px-3 py-2">{i.valorComissao === null ? `${i.percentual}%` : `${money(i.valorComissao)} (${i.percentual}%)`}</td>
                <td className="whitespace-nowrap px-3 py-2">{dateBR(i.indicadoEm.slice(0, 10))}{i.pagaEm ? ` · paga em ${dateBR(i.pagaEm)}` : ""}</td>
                <td className="px-3 py-2 text-right">
                  {["aguardando", "liberada", "revisar"].includes(i.status) && (
                    <Button variant="ghost" size="sm" onClick={() => void cancelarUma(i.id, i.aluno)}>Cancelar</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {liberadas.length > 0 && (
        <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-background/60 p-3">
          <div className="space-y-1">
            <Label htmlFor={`pago-${afiliadoId}`}>Data do Pix</Label>
            <Input id={`pago-${afiliadoId}`} type="date" value={pagoEm} max={hojeISO()} onChange={(e) => setPagoEm(e.target.value)} />
          </div>
          <div className="min-w-[12rem] flex-1 space-y-1">
            <Label htmlFor={`obs-${afiliadoId}`}>Anotação (opcional)</Label>
            <Input id={`obs-${afiliadoId}`} value={obs} onChange={(e) => setObs(e.target.value)} maxLength={200} />
          </div>
          <Button onClick={() => void marcarComoPago()} disabled={ocupado || marcadas.size === 0}>
            {marcadas.size === 0 ? "Marque as comissões" : `Marcar ${money(totalMarcado)} como pago`}
          </Button>
        </div>
      )}
    </div>
  );
}
