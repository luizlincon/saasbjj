import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

export const getTermContent = createServerFn({ method: "GET" })
  .handler(async () => {
    return {
      version: "v1-2026",
      title: "Consentimento para Tratamento de Dados Biométricos",
      content: "Sua biometria facial será utilizada exclusivamente para identificar sua presença nos treinos da Progressive BJJ. O sistema utilizará a biometria para tentar identificar automaticamente o aluno na recepção. Você pode solicitar a exclusão a qualquer momento."
    };
  });
