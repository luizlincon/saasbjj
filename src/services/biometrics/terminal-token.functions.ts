import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { emitirTokenTerminalInternal } from "./terminal-token.server";

/** Token de curta duração do terminal da recepção (ver `terminal-token.server.ts`). */
export const emitirTokenTerminal = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return await emitirTokenTerminalInternal({ supabase: context.supabase, userId: context.userId });
  });
