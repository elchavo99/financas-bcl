import { createClient } from "@supabase/supabase-js";

// Chave publicável: pode ficar no front. A segurança vem das regras (RLS) no banco.
export const sb = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://fhtatikkkuehdldtlgei.supabase.co",
  process.env.NEXT_PUBLIC_SUPABASE_KEY || "sb_publishable_bkD5b0ZSQ2nrjvMbOe2cyQ_lOmxEb2_",
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" } }
);
