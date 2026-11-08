import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const logWhatsappSent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        studentId: z.string().uuid(),
        templateKey: z.string().min(1).max(64),
        message: z.string().min(1).max(2000),
        phone: z.string().min(8).max(25),
      })
      .parse(data)
  )
  .handler(async ({ data, context }) => {
    const { studentId, templateKey, message, phone } = data;

    // Só administração e professor registram cobrança por WhatsApp (a regra do banco também confere).
    const { data: papel } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId)
      .in("role", ["admin", "admin_master", "teacher"])
      .limit(1)
      .maybeSingle();
    if (!papel) throw new Error("Sem permissão");

    const { error } = await context.supabase.from("whatsapp_logs").insert({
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
