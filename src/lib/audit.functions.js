import { createServerFn } from "@tanstack/react-start";
export const validateSecretsPresence = createServerFn({ method: "GET" })
    .handler(async () => {
    return {
        ASAAS_API_KEY: !!process.env["ASAAS_API_KEY"],
        ASAAS_WEBHOOK_TOKEN: !!process.env["ASAAS_WEBHOOK_TOKEN"],
        NODE_ENV: process.env["NODE_ENV"]
    };
});
export const testAsaasAuth = createServerFn({ method: "GET" })
    .handler(async () => {
    const apiKey = process.env["ASAAS_API_KEY"];
    if (!apiKey)
        return { success: false, error: "Missing API Key" };
    try {
        // Non-destructive call: list customers with limit 1
        const response = await fetch("https://www.asaas.com/api/v3/customers?limit=1", {
            headers: {
                'access_token': apiKey,
                'Content-Type': 'application/json'
            }
        });
        return {
            success: response.ok,
            status: response.status,
            production: true
        };
    }
    catch (e) {
        return { success: false, error: String(e) };
    }
});
