import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { enrollFacialProfileInternal, deactivateBiometricsInternal } from "./biometrics.server";

export const enrollFacialProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        studentId: z.string(),
        termVersion: z.string(),
        consentGiven: z.boolean(),
        descriptor: z.any().optional(), 
        photoUrl: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async ({ data, context }) => {
    // Em um contexto real de Cloudflare/TanStack Start, o IP/UA viria do request
    // Mas para o MVP de Auditoria e Terminal, usamos identificadores de log
    const ip = "system-admin-capture";
    const userAgent = "Progressive-Admin-Portal/1.0";

    return await enrollFacialProfileInternal({
      ctx: { supabase: context.supabase as any, userId: context.userId, email: (context as any).claims?.email },
      studentId: data.studentId,
      termVersion: data.termVersion,
      consentGiven: data.consentGiven,
      descriptor: data.descriptor ?? {},
      photoUrl: data.photoUrl ?? null,
      ip,
      userAgent,
    });
  });

export const deactivateBiometrics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ studentId: z.string() }).parse(data))
  .handler(async ({ data, context }) => {
    return await deactivateBiometricsInternal({ supabase: context.supabase as any, userId: context.userId, email: (context as any).claims?.email }, data.studentId);
  });

