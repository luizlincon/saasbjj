import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Lista os provisionamentos de acesso (somente admin). */
export const listAccountProvisioning = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("account_provisioning")
      .select("id, email, status, attempts, error_message, student_id, created_at, updated_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return data ?? [];
  });

/** Reprocessa a criação automática de acesso de um aluno (somente admin). */
export const retryAccountProvisioning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ studentId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: isAdmin } = await context.supabase.rpc("is_admin");
    if (!isAdmin) throw new Error("Apenas administradores podem reprocessar acessos.");

    const { provisionAccessForStudent } = await import("@/lib/account-provisioning.server");
    return await provisionAccessForStudent(data.studentId);
  });
