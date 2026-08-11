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
        descriptor: z.any().optional(), 
        photoUrl: z.string().optional(),
      })
      .parse(data)
  )
  .handler(async ({ data }) => {
    const ip = "127.0.0.1";
    const userAgent = "Progressive/1.0";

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
