import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { hasSupabasePublicEnv } from "./env";

export async function createClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    throw new Error(
      "Configuração do Supabase ausente. Preencha NEXT_PUBLIC_SUPABASE_URL e NEXT_PUBLIC_SUPABASE_ANON_KEY em .env.local."
    );
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Server Components cannot mutate cookies directly; proxy.ts handles refresh.
        }
      },
    },
  });
}

export async function getAuthenticatedTeacher() {
  if (!hasSupabasePublicEnv()) {
    return { supabase: null, user: null, missingEnv: true as const };
  }

  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return { supabase, user: null, missingEnv: false as const };
  }

  // Ensure profile row exists even if user predates trigger setup
  await supabase.from("profiles").upsert(
    {
      id: user.id,
      full_name:
        typeof user.user_metadata?.full_name === "string"
          ? user.user_metadata.full_name
          : null,
    },
    { onConflict: "id", ignoreDuplicates: true }
  );

  return { supabase, user, missingEnv: false as const };
}
