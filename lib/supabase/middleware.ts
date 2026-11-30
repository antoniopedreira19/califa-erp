import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Middleware de sessão: renova cookies do Supabase e bloqueia rotas
 * privadas para usuários sem sessão. NÃO checa perfil/ativo/vínculo
 * com tenant aqui — esse check acontece nos server components
 * (lib/auth/session.ts) porque exige round-trip ao Postgres.
 */
export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;

  const isPublicRoute =
    path === "/login" ||
    path === "/esqueci-senha" ||
    path === "/resetar-senha" ||
    path === "/definir-senha" ||
    path.startsWith("/api/auth/") ||
    path.startsWith("/_next") ||
    path.startsWith("/favicon") ||
    // Fluxo público de solicitação de contratação (Task 022):
    // freelancer preenche dados pessoais via link enviado pelo GP.
    path.startsWith("/form/freelancer-solicitacao/") ||
    path.startsWith("/api/public/freelancer-solicitacao/") ||
    // Fluxo público da carta-proposta de contratação RH (CLT/PJ/estágio):
    // candidato abre o link /proposta/[token] enviado pelo RH e
    // aceita/recusa + preenche dados. Candidato não tem sessão no ERP.
    path.startsWith("/proposta/");

  // Expõe o pathname atual pros layouts/server components (Next 14 não
  // tem forma oficial de ler pathname no server fora do middleware).
  // Precisa ser setado em REQUEST headers (não response) pra chegar via
  // `headers()` dentro dos server components. Usado pelo
  // app/(app)/layout.tsx para redirecionar colaborador pra /perfil.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", path);

  let supabaseResponse = NextResponse.next({
    request: { headers: requestHeaders },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({
            request: { headers: requestHeaders },
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANTE: nunca coloque lógica entre createServerClient() e
  // supabase.auth.getUser(). getUser() revalida o token via Auth API e
  // renova cookies quando necessário — qualquer código no meio pode ficar
  // com uma sessão stale.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user && !isPublicRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  if (user && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/home";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
