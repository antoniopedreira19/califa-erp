import Link from "next/link";

export type TabBeneficios =
  | "quadro"
  | "catalogo"
  | "fechamentos"
  | "solicitacoes"
  | "socios";

type NavItem = {
  key: TabBeneficios;
  label: string;
  href: string;
  badge?: number;
};

type Props = {
  ativo: TabBeneficios;
  pendentes?: number;
  /** Preserva competência no link de volta ao quadro. */
  ano?: number;
  mes?: number;
  podeVerSolicitacoes?: boolean;
  /** Controle de visibilidade da aba Sócios (admin+rh+financeiro). */
  podeVerSocios?: boolean;
};

export function NavBeneficios({
  ativo,
  pendentes = 0,
  ano,
  mes,
  podeVerSolicitacoes = true,
  podeVerSocios = true,
}: Props) {
  const hoje = new Date();
  const anoFinal = ano ?? hoje.getFullYear();
  const mesFinal = mes ?? hoje.getMonth() + 1;

  function hrefTab(key: TabBeneficios): string {
    if (key === "solicitacoes") return "/rh/beneficios/solicitacoes";
    if (key === "socios") {
      const params = new URLSearchParams();
      params.set("ano", String(anoFinal));
      params.set("mes", String(mesFinal));
      return `/rh/beneficios/socios?${params.toString()}`;
    }
    const params = new URLSearchParams();
    params.set("tab", key);
    params.set("ano", String(anoFinal));
    params.set("mes", String(mesFinal));
    return `/rh/beneficios?${params.toString()}`;
  }

  const tabs: NavItem[] = [
    { key: "quadro", label: "Quadro", href: hrefTab("quadro") },
    { key: "catalogo", label: "Catálogo", href: hrefTab("catalogo") },
    { key: "fechamentos", label: "Fechamentos", href: hrefTab("fechamentos") },
    ...(podeVerSocios
      ? [
          {
            key: "socios" as TabBeneficios,
            label: "Sócios",
            href: hrefTab("socios"),
          },
        ]
      : []),
    ...(podeVerSolicitacoes
      ? [
          {
            key: "solicitacoes" as TabBeneficios,
            label: "Solicitações",
            href: hrefTab("solicitacoes"),
            badge: pendentes,
          },
        ]
      : []),
  ];

  return (
    <div className="border-b border-border">
      <nav className="flex gap-6">
        {tabs.map((t) => {
          const isAtivo = t.key === ativo;
          const temBadge = typeof t.badge === "number" && t.badge > 0;
          return (
            <Link
              key={t.key}
              href={t.href}
              prefetch={false}
              className={`px-1 pb-3 text-sm font-medium transition-colors border-b-2 -mb-px inline-flex items-center gap-1.5 ${
                isAtivo
                  ? "border-california-red text-california-red"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <span>{t.label}</span>
              {temBadge && (
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${
                    isAtivo
                      ? "bg-california-red text-white"
                      : "bg-california-red/10 text-california-red"
                  }`}
                >
                  {t.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
