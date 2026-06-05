import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!url || !key) {
  console.error("Supabase env-variabelen ontbreken. Zet VITE_SUPABASE_URL en VITE_SUPABASE_ANON_KEY in je .env.");
}

export const supabase = createClient(url, key);
