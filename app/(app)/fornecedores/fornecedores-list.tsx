"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import {
  Search,
  Archive,
  Undo2,
  Download,
  Loader2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { formatDocumento, formatTelefone, cn } from "@/lib/utils";
import { ROTULO_DO_REGIME, formatarCnae } from "@/lib/fiscal/regime-do-fornecedor";
import type { FornecedorDaLista } from "./colunas-da-lista";
import { inativarFornecedor, reativarFornecedor } from "./actions";
import {
  BarraDosFiltrosDeColuna,
  celulaTexto,
  useFiltrosDeColuna,
  type ColunaFiltravel,
} from "@/components/ui/filtro-de-coluna";

function fornecedorIncompleto(f: FornecedorDaLista): boolean {
  return !f.cep || (!f.banco_codigo && !f.pix_chave);
}

/**
 * As colunas que filtram e ordenam pelo título, como no Excel (decisão 165 —
 * o mesmo filtro da aba PPs do job). Agora agem sobre a página corrente, não
 * sobre o cadastro inteiro: o filtro do topo é server-side (30/11/2026).
 */
function colunasDosFornecedores(
  ehVeiculo: Set<string>,
  descricaoDosCnaes: Record<string, string>,
): ColunaFiltravel<FornecedorDaLista>[] {
  return [
    {
      chave: "nome",
      rotulo: "Nome",
      tipo: "texto",
      celula: (f) => ({
        ...celulaTexto(f.nome),
        busca: [
          f.nome,
          f.razao_social ?? "",
          fornecedorIncompleto(f) ? "Dados incompletos" : "",
          ehVeiculo.has(f.id) ? "Veículo" : "",
        ].join(" "),
      }),
    },
    {
      chave: "tipo",
      rotulo: "Tipo",
      tipo: "texto",
      celula: (f) =>
        celulaTexto(
          f.tipo_pessoa === "fisica"
            ? "PF"
            : f.tipo_pessoa === "juridica"
              ? "PJ"
              : "EX",
        ),
    },
    {
      chave: "documento",
      rotulo: "CNPJ",
      tipo: "texto",
      celula: (f) => {
        if (!f.cpf_cnpj) return celulaTexto(null);
        // Estrangeira grava texto livre (Tax ID / VAT / EIN): mostra como veio.
        const texto =
          f.tipo_pessoa === "estrangeira"
            ? f.cpf_cnpj
            : formatDocumento(f.cpf_cnpj);
        return { ...celulaTexto(texto), busca: `${texto} ${f.cpf_cnpj}` };
      },
    },
    {
      chave: "regime",
      rotulo: "Regime tributário",
      tipo: "texto",
      celula: (f) =>
        celulaTexto(f.regime_tributario ? ROTULO_DO_REGIME[f.regime_tributario] : null),
    },
    {
      chave: "cnae",
      rotulo: "CNAE",
      tipo: "texto",
      celula: (f) => {
        if (!f.cnae) return celulaTexto(null);
        const codigo = formatarCnae(f.cnae);
        const atividade = descricaoDosCnaes[f.cnae];
        return {
          ...celulaTexto(atividade ? `${codigo} · ${atividade}` : codigo, f.cnae),
          busca: `${codigo} ${f.cnae} ${atividade ?? ""}`,
        };
      },
    },
    {
      chave: "contato",
      rotulo: "Contato",
      tipo: "texto",
      celula: (x) => {
        const valores = [
          ...(x.email ? [{ ...celulaTexto(x.email, `1 ${x.email}`), grupo: "E-mail" }] : []),
          ...(x.telefone
            ? [{ ...celulaTexto(formatTelefone(x.telefone), `2 ${x.telefone}`), grupo: "Telefone" }]
            : []),
        ];
        return valores.length > 0 ? valores : { ...celulaTexto(null), grupo: "" };
      },
      rotuloSemGrupo: "(sem contato)",
    },
    {
      chave: "status",
      rotulo: "Status",
      tipo: "texto",
      alinhar: "center",
      celula: (x) => celulaTexto(x.status === "ativo" ? "Ativo" : "Inativo"),
    },
  ];
}

/** Monta os números de página mostrados, com reticências. Até 7 páginas,
 *  todas. Acima disso, mostra a 1ª, a última, e uma janela de 3 em volta da
 *  atual, com "…" onde pula. */
function paginasVisiveis(atual: number, total: number): Array<number | "..."> {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const resultado: Array<number | "..."> = [1];
  const inicio = Math.max(2, atual - 1);
  const fim = Math.min(total - 1, atual + 1);
  if (inicio > 2) resultado.push("...");
  for (let i = inicio; i <= fim; i++) resultado.push(i);
  if (fim < total - 1) resultado.push("...");
  resultado.push(total);
  return resultado;
}

export function FornecedoresList({
  fornecedores,
  veiculoIds,
  descricaoDosCnaes,
  podeExportar,
  podeInativar,
  busca,
  mostrarInativos,
  pagina,
  porPagina,
  totalFiltrado,
  totalPaginas,
  ativosTotal,
  inativosTotal,
}: {
  podeExportar: boolean;
  fornecedores: FornecedorDaLista[];
  descricaoDosCnaes: Record<string, string>;
  podeInativar: boolean;
  veiculoIds: string[];
  busca: string;
  mostrarInativos: boolean;
  pagina: number;
  porPagina: number;
  totalFiltrado: number;
  totalPaginas: number;
  ativosTotal: number;
  inativosTotal: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const ehVeiculo = React.useMemo(() => new Set(veiculoIds), [veiculoIds]);

  const [buscaInput, setBuscaInput] = React.useState(busca);
  const [buscando, setBuscando] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [askInativar, setAskInativar] = React.useState<
    { id: string; nome: string } | null
  >(null);

  /** Sincroniza o input quando a URL muda por outra via (voltar do navegador,
   *  limpar busca por outro botão). */
  React.useEffect(() => {
    setBuscaInput(busca);
  }, [busca]);

  /** Atualiza a URL preservando os outros params. Reseta a página pra 1
   *  quando muda a busca ou o "mostrar inativos" — senão a navegação cai
   *  numa página que pode nem existir no novo filtro. */
  const atualizarUrl = React.useCallback(
    (mudancas: Record<string, string | null>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [chave, valor] of Object.entries(mudancas)) {
        if (valor === null || valor === "") params.delete(chave);
        else params.set(chave, valor);
      }
      const qs = params.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname);
    },
    [router, pathname, searchParams],
  );

  /** Debounce 300ms: a tela espera parar de digitar pra bater no servidor. */
  React.useEffect(() => {
    if (buscaInput === busca) return;
    setBuscando(true);
    const t = setTimeout(() => {
      atualizarUrl({
        q: buscaInput.trim() || null,
        pagina: null,
      });
    }, 300);
    return () => clearTimeout(t);
    // atualizarUrl muda a cada render (closure sobre searchParams); deixa
    // de fora pra não disparar o debounce por conta própria.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buscaInput, busca]);

  // Quando a URL (busca) alcança o input, o debounce pode zerar.
  React.useEffect(() => {
    setBuscando(false);
  }, [busca, pagina, mostrarInativos]);

  const colunasDaTabela = React.useMemo(
    () => colunasDosFornecedores(ehVeiculo, descricaoDosCnaes),
    [ehVeiculo, descricaoDosCnaes],
  );
  const colunas = useFiltrosDeColuna(fornecedores, colunasDaTabela, {
    guardarEm: "cadastro-fornecedores",
  });
  const filtered = colunas.visiveis;

  const [exportando, setExportando] = React.useState(false);
  const [erroExportar, setErroExportar] = React.useState<string | null>(null);
  const filtrado = busca.trim() !== "" || mostrarInativos || colunas.ativo;

  /**
   * Baixa em Excel os fornecedores que batem com a busca e o filtro de
   * inativos atuais (não só a página corrente). A rota lê o cadastro inteiro
   * de cada um pelos mesmos filtros.
   */
  async function exportar() {
    if (exportando) return;
    setExportando(true);
    setErroExportar(null);
    try {
      const res = await fetch("/api/fornecedores/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          busca: busca.trim(),
          inativos: mostrarInativos,
          filtrado,
        }),
      });
      if (!res.ok) {
        const corpo = (await res.json().catch(() => null)) as { error?: string } | null;
        setErroExportar(corpo?.error ?? "Não foi possível gerar a planilha. Tente de novo.");
        return;
      }
      const nome =
        /filename\*=UTF-8''([^;]+)/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ??
        "Fornecedores.xlsx";
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = decodeURIComponent(nome);
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      console.error("[fornecedores.exportar]", e);
      setErroExportar("Não foi possível gerar a planilha. Tente de novo.");
    } finally {
      setExportando(false);
    }
  }

  function handleInativarConfirm() {
    if (!askInativar) return;
    const target = askInativar;
    startTransition(async () => {
      const res = await inativarFornecedor(target.id);
      if (!res.ok) alert(res.message);
      setAskInativar(null);
      router.refresh();
    });
  }

  function handleReativar(id: string) {
    startTransition(async () => {
      const res = await reativarFornecedor(id);
      if (!res.ok) alert(res.message);
      router.refresh();
    });
  }

  function irParaPagina(destino: number) {
    const alvo = Math.min(Math.max(1, destino), totalPaginas);
    if (alvo === pagina) return;
    atualizarUrl({ pagina: alvo === 1 ? null : String(alvo) });
  }

  const primeiraLinha = totalFiltrado === 0 ? 0 : (pagina - 1) * porPagina + 1;
  const ultimaLinha = Math.min(pagina * porPagina, totalFiltrado);
  const paginas = paginasVisiveis(pagina, totalPaginas);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="relative w-full md:max-w-sm">
          {buscando ? (
            <Loader2 className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-california-red" />
          ) : (
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          )}
          <Input
            value={buscaInput}
            onChange={(e) => setBuscaInput(e.target.value)}
            placeholder="Buscar por nome, documento ou e-mail..."
            className="pl-10"
          />
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted-foreground">
            {ativosTotal.toLocaleString("pt-BR")} {ativosTotal === 1 ? "ativo" : "ativos"}
            {inativosTotal > 0 ? ` · ${inativosTotal.toLocaleString("pt-BR")} inativos` : ""}
          </span>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={mostrarInativos}
              onChange={(e) =>
                atualizarUrl({
                  inativos: e.target.checked ? "1" : null,
                  pagina: null,
                })
              }
              className="h-4 w-4 rounded border-border accent-california-red"
            />
            <span className="text-muted-foreground">Mostrar inativos</span>
          </label>
          {podeExportar && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={exportar}
                  disabled={exportando || totalFiltrado === 0}
                  className="inline-flex h-[34px] items-center gap-1.5 rounded-lg border border-border bg-white px-3.5 text-[12.5px] font-semibold text-foreground transition-colors hover:border-california-red/30 hover:bg-california-red/[0.06] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {exportando ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-california-red" />
                  ) : (
                    <Download className="h-3.5 w-3.5 text-california-red" />
                  )}
                  {exportando ? "Exportando…" : "Exportar Excel"}
                </button>
              </TooltipTrigger>
              <TooltipContent side="bottom" align="end">
                {totalFiltrado === 1
                  ? "O fornecedor da busca"
                  : `Os ${totalFiltrado.toLocaleString("pt-BR")} fornecedores da busca`}
                {filtrado ? ", com os filtros aplicados" : ""}, com todos os dados do cadastro
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {erroExportar && (
        <p className="text-right text-[12px] text-california-red">{erroExportar}</p>
      )}

      {colunas.ativo && (
        <BarraDosFiltrosDeColuna
          visiveis={colunas.visiveis.length}
          total={colunas.total}
          singular="fornecedor"
          plural="fornecedores"
          onLimpar={colunas.limpar}
        />
      )}

      <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-soft">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{colunas.titulo("nome")}</TableHead>
              <TableHead>{colunas.titulo("tipo")}</TableHead>
              <TableHead>{colunas.titulo("documento")}</TableHead>
              <TableHead>{colunas.titulo("regime")}</TableHead>
              <TableHead>{colunas.titulo("cnae")}</TableHead>
              <TableHead>{colunas.titulo("contato")}</TableHead>
              <TableHead>{colunas.titulo("status")}</TableHead>
              <TableHead className="w-[80px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  {totalFiltrado === 0
                    ? busca.trim()
                      ? `Nenhum fornecedor encontrado para “${busca.trim()}”.`
                      : "Nenhum resultado."
                    : "Nenhum fornecedor com esse filtro."}
                </TableCell>
              </TableRow>
            )}
            {filtered.map((f) => {
              const href = `/fornecedores/${f.id}`;
              return (
              <TableRow
                key={f.id}
                role="link"
                tabIndex={0}
                onClick={() => router.push(href)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    router.push(href);
                  }
                }}
                className="cursor-pointer hover:bg-muted/50 focus-visible:outline-none focus-visible:bg-muted/50"
              >
                <TableCell>
                  <div className="flex items-center gap-2">
                    <Link
                      href={href}
                      prefetch={false}
                      onClick={(e) => e.stopPropagation()}
                      className="font-medium text-foreground hover:text-california-red transition-colors"
                    >
                      {f.nome}
                    </Link>
                    {fornecedorIncompleto(f) && (
                      <span className="inline-flex items-center rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                        Dados incompletos
                      </span>
                    )}
                    {ehVeiculo.has(f.id) && (
                      <Link
                        href={`/cadastros/veiculos/${f.id}`}
                        prefetch={false}
                        onClick={(e) => e.stopPropagation()}
                        title="Também é veículo de mídia: veja em Cadastros › Veículos."
                        className="inline-flex items-center rounded-md border border-border bg-muted/50 px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors hover:border-california-red/40 hover:text-california-red"
                      >
                        Veículo
                      </Link>
                    )}
                  </div>
                  {f.razao_social && (
                    <TruncateTooltip
                      as="p"
                      text={f.razao_social}
                      className="text-xs text-muted-foreground max-w-[280px]"
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="outline">
                    {f.tipo_pessoa === "fisica"
                      ? "PF"
                      : f.tipo_pessoa === "juridica"
                        ? "PJ"
                        : "EX"}
                  </Badge>
                </TableCell>
                <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                  {f.cpf_cnpj
                    ? f.tipo_pessoa === "estrangeira"
                      ? f.cpf_cnpj
                      : formatDocumento(f.cpf_cnpj)
                    : "—"}
                </TableCell>
                <TableCell className="whitespace-nowrap text-xs text-foreground">
                  {f.regime_tributario ? ROTULO_DO_REGIME[f.regime_tributario] : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-xs">
                  {f.cnae ? (
                    <>
                      <div className="font-mono text-foreground">{formatarCnae(f.cnae)}</div>
                      {descricaoDosCnaes[f.cnae] && (
                        <TruncateTooltip
                          as="p"
                          text={descricaoDosCnaes[f.cnae]}
                          className="text-muted-foreground max-w-[240px]"
                        />
                      )}
                    </>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  <div>{f.email ?? "—"}</div>
                  {f.telefone && <div>{formatTelefone(f.telefone)}</div>}
                </TableCell>
                <TableCell>
                  {f.status === "ativo" ? (
                    <Badge variant="soft">Ativo</Badge>
                  ) : (
                    <Badge variant="neutral">Inativo</Badge>
                  )}
                </TableCell>
                <TableCell onClick={(e) => e.stopPropagation()}>
                  {!podeInativar ? null : f.status === "ativo" ? (
                    <button
                      type="button"
                      onClick={() =>
                        setAskInativar({ id: f.id, nome: f.nome })
                      }
                      disabled={pending}
                      title="Inativar"
                      className="p-2 rounded-lg text-muted-foreground hover:text-california-red hover:bg-accent transition-colors disabled:opacity-50"
                    >
                      <Archive className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleReativar(f.id)}
                      disabled={pending}
                      title="Reativar"
                      className="p-2 rounded-lg text-muted-foreground hover:text-california-red hover:bg-accent transition-colors disabled:opacity-50"
                    >
                      <Undo2 className="h-4 w-4" />
                    </button>
                  )}
                </TableCell>
              </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {totalFiltrado > 0 && (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <p className="text-[12.5px] text-muted-foreground">
            Mostrando{" "}
            <span className="font-semibold text-foreground">
              {primeiraLinha.toLocaleString("pt-BR")}–{ultimaLinha.toLocaleString("pt-BR")}
            </span>{" "}
            de{" "}
            <span className="font-semibold text-foreground">
              {totalFiltrado.toLocaleString("pt-BR")}
            </span>{" "}
            {totalFiltrado === 1 ? "fornecedor" : "fornecedores"}
          </p>
          {totalPaginas > 1 && (
            <nav className="flex items-center gap-1" aria-label="Paginação">
              <BotaoPaginacao
                onClick={() => irParaPagina(1)}
                disabled={pagina === 1}
                aria-label="Primeira página"
              >
                <ChevronsLeft className="h-4 w-4" />
              </BotaoPaginacao>
              <BotaoPaginacao
                onClick={() => irParaPagina(pagina - 1)}
                disabled={pagina === 1}
                aria-label="Página anterior"
              >
                <ChevronLeft className="h-4 w-4" />
              </BotaoPaginacao>
              {paginas.map((p, i) =>
                p === "..." ? (
                  <span
                    key={`gap-${i}`}
                    className="px-2 text-[12.5px] text-muted-foreground"
                    aria-hidden
                  >
                    …
                  </span>
                ) : (
                  <BotaoPaginacao
                    key={p}
                    onClick={() => irParaPagina(p)}
                    ativa={p === pagina}
                    aria-label={`Página ${p}`}
                    aria-current={p === pagina ? "page" : undefined}
                  >
                    {p}
                  </BotaoPaginacao>
                ),
              )}
              <BotaoPaginacao
                onClick={() => irParaPagina(pagina + 1)}
                disabled={pagina === totalPaginas}
                aria-label="Próxima página"
              >
                <ChevronRight className="h-4 w-4" />
              </BotaoPaginacao>
              <BotaoPaginacao
                onClick={() => irParaPagina(totalPaginas)}
                disabled={pagina === totalPaginas}
                aria-label="Última página"
              >
                <ChevronsRight className="h-4 w-4" />
              </BotaoPaginacao>
            </nav>
          )}
        </div>
      )}

      <ConfirmDialog
        open={askInativar !== null}
        onOpenChange={(o) => !o && setAskInativar(null)}
        title="Inativar fornecedor?"
        description={
          <>
            <strong className="text-foreground">{askInativar?.nome}</strong>{" "}
            deixa de aparecer nos itens de versão de orçamento. O histórico é
            preservado e você pode reativar a qualquer momento.
          </>
        }
        confirmLabel="Inativar"
        cancelLabel="Voltar"
        variant="destructive"
        pending={pending}
        onConfirm={handleInativarConfirm}
      />
    </div>
  );
}

function BotaoPaginacao({
  children,
  ativa,
  disabled,
  onClick,
  ...rest
}: {
  children: React.ReactNode;
  ativa?: boolean;
  disabled?: boolean;
  onClick: () => void;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onClick" | "disabled" | "children">) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "inline-flex h-8 min-w-8 items-center justify-center rounded-md border px-2 text-[12.5px] font-semibold transition-colors",
        ativa
          ? "border-california-red bg-california-red text-white"
          : "border-border bg-white text-foreground hover:border-california-red/30 hover:bg-california-red/[0.06]",
        disabled && "cursor-not-allowed opacity-40 hover:border-border hover:bg-white",
      )}
      {...rest}
    >
      {children}
    </button>
  );
}
