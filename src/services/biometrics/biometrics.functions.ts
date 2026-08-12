import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { enrollFacialProfileInternal, deactivateBiometricsInternal } from "./biometrics.server";

export const enrollFacialProfile = createServerFn({ method: "POST" })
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
  .handler(async ({ data }) => {
    // Em um contexto real de Cloudflare/TanStack Start, o IP/UA viria do request
    // Mas para o MVP de Auditoria e Terminal, usamos identificadores de log
    const ip = "system-admin-capture";
    const userAgent = "Progressive-Admin-Portal/1.0";

    return await enrollFacialProfileInternal({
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
  .inputValidator((data) => z.object({ studentId: z.string() }).parse(data))
  .handler(async ({ data }) => {
    return await deactivateBiometricsInternal(data.studentId);
  });

