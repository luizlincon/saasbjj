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
  .handler(async ({ data, request }) => {
    const ip = request.headers.get("x-forwarded-for") || "unknown";
    const userAgent = request.headers.get("user-agent") || "unknown";

    return await enrollFacialProfileInternal({
      ...data,
      ip,
      userAgent,
    });
  });

export const deactivateBiometrics = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ studentId: z.string() }).parse(data))
  .handler(async ({ data }) => {
    return await deactivateBiometricsInternal(data.studentId);
  });
