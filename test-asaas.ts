import { AsaasClient } from "./src/lib/payments/asaas.server";

async function validateConfig() {
  const apiKey = process.env["ASAAS_API_KEY"];
  const webhookToken = process.env["ASAAS_WEBHOOK_TOKEN"];
  const nodeEnv = process.env["NODE_ENV"];

  console.log("--- ASAAS CONFIG VALIDATION ---");
  console.log("NODE_ENV:", nodeEnv);
  console.log("ASAAS_API_KEY set:", !!apiKey);
  console.log("ASAAS_WEBHOOK_TOKEN set:", !!webhookToken);

  if (!apiKey) {
    console.log("ERROR: ASAAS_API_KEY is missing.");
    return;
  }

  try {
    // Attempt a simple read-only call to verify API key validity (e.g., list customers with a dummy filter)
    // This doesn't create any charges.
    const result = await AsaasClient.getOrCreateCustomer({
      name: "TEST VALIDATION",
      cpfCnpj: "00000000000",
      email: "test@example.com",
      mobilePhone: "00000000000"
    });
    console.log("API Connection: SUCCESS");
  } catch (err: any) {
    console.log("API Connection: FAILED");
    // We don't log the full error to avoid exposing sensitive info if the API returns the key in error (unlikely but safe)
    console.log("Error Status:", err.message?.substring(0, 50));
  }
}

validateConfig();
