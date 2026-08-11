import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

export const logWhatsappSent = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        studentId: z.string(),
        templateKey: z.string(),
        message: z.string(),
        phone: z.string(),
      })
      .parse(data)
  )
  .handler(async ({ data, context }) => {
    const { studentId, templateKey, message, phone } = data;
    
    // Pegar o usuário logado do middleware (se disponível) ou inferir do contexto Supabase
    // Como a RLS cuida da segurança, vamos inserir o log.
    const { error } = await supabase.from("whatsapp_logs").insert({
      student_id: studentId,
      template_key: templateKey,
      message: message,
      phone: phone,
      // sent_by será preenchido pelo default auth.uid() se houver trigger/default, 
      // ou podemos passar explicitamente se o context tiver o userId.
    });

    if (error) {
      console.error("Error logging whatsapp:", error);
      throw new Error("Falha ao registrar log de cobrança");
    }

    return { success: true };
  });
