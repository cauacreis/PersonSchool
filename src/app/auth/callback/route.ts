import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { hasSupabasePublicEnv } from "@/lib/supabase/env";

type EmailOtpType =
  | "signup"
  | "recovery"
  | "email"
  | "magiclink"
  | "invite"
  | "email_change";

const ALLOWED_OTP_TYPES = new Set<EmailOtpType>([
  "signup",
  "recovery",
  "email",
  "magiclink",
  "invite",
  "email_change",
]);

function getSafeNext(rawNext: string | null): string {
  if (!rawNext) return "/dashboard";
  if (!rawNext.startsWith("/")) return "/dashboard";
  if (rawNext.startsWith("//") || rawNext.startsWith("/\\")) return "/dashboard";
  return rawNext;
}

export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;

  if (!hasSupabasePublicEnv()) {
    return NextResponse.redirect(`${origin}/login`);
  }

  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const safeNext = getSafeNext(searchParams.get("next"));

  const pendingCookies: Array<{
    name: string;
    value: string;
    options?: Parameters<NextResponse["cookies"]["set"]>[2];
  }> = [];

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach((cookie) => pendingCookies.push(cookie));
        },
      },
    }
  );

  let authenticated = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    authenticated = !error;
  } else if (
    tokenHash &&
    type &&
    ALLOWED_OTP_TYPES.has(type as EmailOtpType)
  ) {
    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    authenticated = !error;
  }

  if (authenticated) {
    const response = NextResponse.redirect(new URL(safeNext, origin));
    for (const { name, value, options } of pendingCookies) {
      response.cookies.set(name, value, options);
    }
    return response;
  }

  return NextResponse.redirect(`${origin}/login?error=link_invalido`);
}
