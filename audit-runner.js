import { validateSecretsPresence, testAsaasAuth } from "./src/lib/audit.functions.ts";
async function runAudit() {
    console.log("--- SECRETS AUDIT ---");
    const presence = await validateSecretsPresence();
    console.log("Presence check:", JSON.stringify(presence));
    if (presence.ASAAS_API_KEY) {
        console.log("Testing Asaas API connection...");
        const authTest = await testAsaasAuth();
        console.log("Auth test result:", JSON.stringify(authTest));
    }
}
runAudit().catch(console.error);
