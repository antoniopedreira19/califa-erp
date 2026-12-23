import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { souMembroDoComite } from "@/lib/data/comite";
import { Sidebar } from "@/components/sidebar";
import { urlDaFotoDePerfil } from "@/lib/perfil/foto-de-perfil";
import { RastroDeNavegacao } from "@/components/voltar/rastro-de-navegacao";
import { AvisoDeVersaoNova } from "@/components/aviso-de-versao-nova";
import { InjetarBoasVindas } from "./_boas-vindas/injetar-boas-vindas";
import { BotaoSuporte } from "@/components/suporte/botao-suporte";
import { contarChamadosPendentesDoSuporte } from "@/lib/data/chamados";
import { roleLabel } from "@/lib/types";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession();

  // Role `colaborador`: acesso restrito só a /perfil. Sem sidebar.
  // Qualquer rota ≠ /perfil redireciona pra lá. Fluxo: colaborador recebe
  // acesso via convite com role inicial colaborador (ver docs/modulos/rh/
  // 25-ferias.md §9).
  //
  // Fail-closed: se o header x-pathname vier vazio (middleware falhou em
  // setar), tratamos como rota desconhecida e redirecionamos pra /perfil.
  // Melhor bloquear acesso legítimo do que vazar página sensível por
  // ausência de header.
  if (session.activeRole === "colaborador") {
    const pathname = headers().get("x-pathname") ?? "";
    if (!pathname.startsWith("/perfil")) {
      redirect("/perfil");
    }

    return (
      <div className="min-h-screen bg-background">
        <AvisoDeVersaoNova />
        <Suspense fallback={null}>
          <InjetarBoasVindas />
        </Suspense>
        <main>
          <div className="px-5 py-6 md:px-8 md:py-8 max-w-[1680px] mx-auto">
            {children}
          </div>
        </main>
      </div>
    );
  }

  // O Comitê de Aprovações na barra lateral (decisão 223): o administrador
  // sempre; os outros, se forem membros. Uma leitura curta e indexada, só
  // para quem não é administrador nem freelancer.
  const supabaseLayout = createClient();
  // Foto de perfil no avatar do rodapé (a mesma do cadastro de boas-vindas,
  // colaboradores.foto_path). Leitura curta pelo índice único de user_id,
  // em paralelo com a do Comitê.
  // O número da aba "Ajuda" só existe para o administrador (decisão 352,
  // D9): uma contagem de cabeçalho, em paralelo com as outras duas.
  const ehSuporte = session.activeRole === "administrador";
  const [doComite, fotoUrl, chamadosPendentes] = await Promise.all([
    session.activeRole === "administrador"
      ? true
      : session.activeRole !== "freelancer"
        ? souMembroDoComite(
            supabaseLayout,
            session.activeTenant.id,
            session.profile.id,
          )
        : false,
    supabaseLayout
      .from("colaboradores")
      .select("foto_path")
      .eq("user_id", session.profile.id)
      .eq("tenant_id", session.activeTenant.id)
      .maybeSingle()
      .then(({ data }) =>
        urlDaFotoDePerfil(
          (data as { foto_path: string | null } | null)?.foto_path,
        ),
      ),
    ehSuporte
      ? contarChamadosPendentesDoSuporte(supabaseLayout, session.activeTenant.id)
      : 0,
  ]);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        role={session.activeRole}
        nome={session.profile.nome}
        doComite={doComite}
        fotoUrl={fotoUrl}
      />
      {/* Rastro das páginas desta aba, para o botão Voltar (decisão 108).
          Não desenha nada; o Suspense é exigência do useSearchParams. */}
      <Suspense fallback={null}>
        <RastroDeNavegacao />
      </Suspense>
      {/* "O sistema foi atualizado": a aba aberta antes de um deploy fica
          na versão antiga até recarregar. */}
      <AvisoDeVersaoNova />
      {/* Aba "Ajuda" na borda direita: abre um chamado de suporte com a
          tela atual (decisão 352). O papel Colaborador, acima, não tem. */}
      <BotaoSuporte
        usuarioId={session.profile.id}
        nome={session.profile.nome}
        perfil={roleLabel(session.activeRole)}
        ehSuporte={ehSuporte}
        pendentes={chamadosPendentes}
      />
      {/* Wizard de boas-vindas: aparece pra quem tem vínculo ativo em
          colaboradores (exceto sócio) e ainda não completou o perfil. */}
      <Suspense fallback={null}>
        <InjetarBoasVindas />
      </Suspense>
      {/* pl-[76px] = largura colapsada da sidebar.
          Ao hover, ela expande POR CIMA do conteúdo.

          max-w-[1680px] com px-8 = 1616px de conteúdo. É o ÚNICO teto de
          largura das telas principais, que não definem largura própria
          (decisão 085). Mudar aqui alarga todas elas juntas. */}
      <main className="md:pl-[76px]">
        <div className="px-5 py-6 md:px-8 md:py-8 max-w-[1680px] mx-auto pt-20 md:pt-8">
          {children}
        </div>
      </main>
    </div>
  );
}
