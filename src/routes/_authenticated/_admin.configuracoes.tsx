import { createFileRoute } from '@tanstack/react-router'
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-router";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { useState } from "react";
import { Save, AlertCircle } from "lucide-react";

export const Route = createFileRoute("/_authenticated/_admin/configuracoes")({
  component: ConfigPage,
});

function ConfigPage() {
  const [saving, setSaving] = useState<string | null>(null);

  const { data: templates, isLoading, refetch } = useQuery({
    queryKey: ["config-templates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whatsapp_templates")
        .select("*")
        .order("key");
      if (error) throw error;
      return data;
    },
  });

  const handleSave = async (template: any) => {
    setSaving(template.id);
    try {
      const { error } = await supabase
        .from("whatsapp_templates")
        .update({
          body: template.body,
          name: template.name,
          active: template.active
        })
        .eq("id", template.id);
      
      if (error) throw error;
      toast.success("Template atualizado com sucesso");
      refetch();
    } catch (err: any) {
      toast.error(err.message || "Erro ao salvar template");
    } finally {
      setSaving(null);
    }
  };

  return (
    <AppShell>
      <PageHeader 
        title="Configurações" 
        description="Gerencie os templates de WhatsApp e regras do sistema." 
      />

      <div className="space-y-8">
        <section className="space-y-6">
          <h2 className="text-xl font-display">Templates de WhatsApp</h2>
          <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-4 flex gap-3 text-sm text-yellow-700">
            <AlertCircle className="h-5 w-5 shrink-0" />
            <p>
              Use as variáveis entre chaves duplas: <code>{"{{nome}}"}</code>, <code>{"{{plano}}"}</code>, 
              <code>{"{{data_vencimento}}"}</code>, <code>{"{{dias_atraso}}"}</code>, <code>{"{{link_regularizacao}}"}</code>.
            </p>
          </div>

          {isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <div className="grid gap-6">
              {templates?.map((t) => (
                <div key={t.id} className="rounded-lg border border-border bg-card p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="space-y-1">
                      <Label className="text-lg">{t.name}</Label>
                      <p className="text-xs text-muted-foreground uppercase tracking-wider">{t.key}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Label htmlFor={`active-${t.id}`} className="text-xs">Ativo</Label>
                      <Switch 
                        id={`active-${t.id}`}
                        checked={t.active}
                        onCheckedChange={(checked) => handleSave({...t, active: checked})}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Corpo da Mensagem</Label>
                    <Textarea 
                      value={t.body}
                      onChange={(e) => {
                        // Atualização local para o usuário digitar
                        const newTemplates = [...(templates || [])];
                        const idx = newTemplates.findIndex(x => x.id === t.id);
                        newTemplates[idx].body = e.target.value;
                        // Nota: Ideally use a form manager, but for this audit simplicity:
                      }}
                      rows={4}
                    />
                  </div>

                  <div className="flex justify-end">
                    <Button 
                      size="sm" 
                      onClick={() => handleSave(t)}
                      disabled={saving === t.id}
                    >
                      <Save className="mr-2 h-4 w-4" />
                      {saving === t.id ? "Salvando..." : "Salvar Alterações"}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
