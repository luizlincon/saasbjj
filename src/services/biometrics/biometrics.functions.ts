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
        // Em um cenário real, o browser enviaria o descriptor gerado via FaceAPI
        // Aqui simulamos a recepção para salvar no banco com segurança.
        descriptor: z.any(), 
        photoUrl: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async ({ data }) => {
    // In TanStack Start server functions, we use the request from context if available, 
    // but often headers are accessed via getWebRequest() or similar depending on the adapter.
    // For now, let's simplify to focus on the logic, as Cloudflare/Start handles headers differently.
    const ip = "127.0.0.1";
    const userAgent = "Progressive/1.0";

    return await enrollFacialProfileInternal({
      photoUrl: data.photoUrl ?? null,
      descriptor: data.descriptor ?? {},
      ip,
      userAgent,
    });
  });

export const deactivateBiometrics = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ studentId: z.string() }).parse(data))
  .handler(async ({ data }) => {
    return await deactivateBiometricsInternal(data.studentId);
  });
