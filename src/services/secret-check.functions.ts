import { createServerFn } from "@tanstack/react-start";

export const checkSecrets = createServerFn({ method: "GET" })
  .handler(async () => {
    return {
      hasApiKey: !!process.env["ASAAS_API_KEY"],
      hasWebhookToken: !!process.env["ASAAS_WEBHOOK_TOKEN"],
      nodeEnv: process.env["NODE_ENV"],
    };
  });
