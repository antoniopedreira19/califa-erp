"use client";

/**
 * O topo da lista de Contas a Pagar (decisão 328): o seletor de visões, o menu
 * da visão aberta, os botões do painel (Colunas e Filtros) e as etiquetas do
 * que está filtrando. O "*" no nome é mudança que ainda não foi salva.
 */

import * as React from "react";
import { Check, ChevronDown, Columns3, Filter, Loader2, MoreHorizontal, Star, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ConfigDaVisao } from "@/lib/validations/visao-do-grid";
import { CONFIG_PADRAO, filtrosEmTexto, normalizar, type Visao } from "./modelo";
import type { AbaDoPainel } from "./painel";
import type { Visoes } from "./use-visoes";

export type PedidoDeNome = { acao: "nova" | "salvar_como" | "renomear"; config?: ConfigDaVisao } | null;

const BOTAO =
  "inline-flex h-10 items-center gap-2 rounded-lg border border-border bg-white px-3.5 text-sm font-medium transition-colors hover:border-california-red/40";

export function BarraDaVisao({
  v,
  contar,
  onPainel,
  pedido,
  onPedido,
  aviso,
}: {
  v: Visoes;
  /** Quantos títulos a visão mostra. Só é chamada com o seletor aberto. */
  contar: (c: ConfigDaVisao) => number;
  onPainel: (a: AbaDoPainel) => void;
  pedido: PedidoDeNome;
  onPedido: (p: PedidoDeNome) => void;
  aviso: (texto: string) => void;
}) {
  const [lista, setLista] = React.useState(false);
  const [menu, setMenu] = React.useState(false);
  const [excluindo, setExcluindo] = React.useState(false);
  const [pendente, setPendente] = React.useState(false);
  const alterada = v.alterada(v.ativa.id);
  const ativos = filtrosEmTexto(v.config.filtros);
  const grupos: Array<{ rotulo: string; visoes: Visao[] }> = [
    { rotulo: "Do sistema", visoes: v.visoes.filter((x) => x.sistema) },
    { rotulo: "Minhas visões", visoes: v.visoes.filter((x) => !x.sistema) },
  ];
  const doSistema = v.ativa.sistema ? "Visão do sistema não muda. Use Salvar como." : null;

  async function excluir() {
    const { nome } = v.ativa;
    setPendente(true);
    const erro = await v.excluir();
    setPendente(false);
    setExcluindo(false);
    aviso(erro ?? `Visão “${nome}” excluída.`);
  }

  const item = (rotulo: string, fazer: () => void, motivo: string | null = null, perigo = false) => (
    <button
      type="button"
      role="menuitem"
      disabled={motivo !== null}
      title={motivo ?? undefined}
      onClick={() => {
        setMenu(false);
        fazer();
      }}
      className={cn(
        "flex w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted disabled:cursor-not-allowed disabled:text-muted-foreground/50 disabled:hover:bg-transparent",
        perigo && "text-california-red",
      )}
    >
      {rotulo}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Popover open={lista} onOpenChange={setLista}>
        <PopoverTrigger className={cn(BOTAO, "w-[270px]")} aria-label={`Visão: ${v.ativa.nome}. Trocar de visão`}>
          <span className="text-muted-foreground">Visão</span>
          <span
            className="min-w-0 flex-1 truncate text-left font-semibold"
            title={alterada ? `${v.ativa.nome} · há alterações não salvas` : v.ativa.nome}
          >
            {alterada && "* "}
            {v.ativa.nome}
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent className="max-h-[420px] w-[320px] overflow-y-auto p-1.5">
          {grupos.map((g) => (
            <div key={g.rotulo} className="pb-1.5 last:pb-0">
              <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">{g.rotulo}</p>
              {g.visoes.length === 0 && (
                <p className="px-2.5 py-1.5 text-[13px] text-muted-foreground">Nenhuma ainda. Use Nova ou Salvar como.</p>
              )}
              {g.visoes.map((x) => {
                const aberta = x.id === v.ativa.id;
                return (
                  <button
                    key={x.id}
                    type="button"
                    aria-current={aberta}
                    onClick={() => {
                      v.escolher(x.id);
                      setLista(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-sm hover:bg-muted",
                      aberta && "bg-california-red/[0.06] font-semibold",
                    )}
                  >
                    <Check className={cn("h-4 w-4 shrink-0 text-california-red", !aberta && "invisible")} />
                    <span className="min-w-0 flex-1 truncate" title={x.nome}>
                      {v.alterada(x.id) && "* "}
                      {x.nome}
                    </span>
                    {x.id === v.padraoId && (
                      <span title="Abre por padrão">
                        <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                      </span>
                    )}
                    <span className="text-xs tabular-nums text-muted-foreground">{lista && contar(v.configDe(x))}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </PopoverContent>
      </Popover>

      <Popover open={menu} onOpenChange={setMenu}>
        <PopoverTrigger className={cn(BOTAO, "w-10 justify-center px-0")} aria-label="Menu da visão" title="Menu da visão">
          <MoreHorizontal className="h-4 w-4" />
        </PopoverTrigger>
        <PopoverContent className="w-[220px] p-1.5" role="menu">
          {item("Nova", () => onPedido({ acao: "nova" }))}
          {item("Salvar como", () => onPedido({ acao: "salvar_como" }))}
          {item("Renomear", () => onPedido({ acao: "renomear" }), doSistema)}
          {item(
            "Abrir por padrão",
            async () => {
              const { nome } = v.ativa;
              aviso((await v.abrirPorPadrao()) ?? `“${nome}” abre por padrão.`);
            },
            v.padraoId === v.ativa.id ? "Já abre por padrão." : null,
          )}
          {item(
            "Descartar alterações",
            () => {
              v.descartar();
              aviso("Alterações descartadas.");
            },
            alterada ? null : "Não há alterações.",
          )}
          <div className="my-1 h-px bg-border" />
          {item("Excluir", () => setExcluindo(true), doSistema, true)}
        </PopoverContent>
      </Popover>

      <span className="mx-1 h-6 w-px bg-border" />

      <button type="button" className={BOTAO} onClick={() => onPainel("colunas")}>
        <Columns3 className="h-4 w-4" /> Colunas
      </button>
      <button type="button" className={BOTAO} onClick={() => onPainel("filtros")}>
        <Filter className="h-4 w-4" /> Filtros
        {ativos.length > 0 && (
          <span className="rounded-full bg-california-red px-1.5 text-xs font-semibold text-white">{ativos.length}</span>
        )}
      </button>

      {ativos.map((a) => {
        const texto = a.id === "periodo" ? a.valor : `${a.rotulo}: ${a.valor}`;
        return (
          <span key={a.id} className="inline-flex max-w-[320px] items-center gap-1 rounded-full bg-muted py-1 pl-3 pr-1 text-[13px]">
            <span className="truncate" title={texto}>
              {texto}
            </span>
            <button
              type="button"
              aria-label={`Tirar o filtro ${texto}`}
              onClick={() => v.mudar((c) => ({ ...c, filtros: a.sem }))}
              className="rounded-full p-1 text-muted-foreground hover:bg-white hover:text-california-red"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        );
      })}

      {pedido && (
        <NomeDaVisao
          key={pedido.acao}
          pedido={pedido}
          v={v}
          onFechar={() => onPedido(null)}
          aviso={aviso}
          onNova={() => onPainel("colunas")}
        />
      )}
      <ConfirmDialog
        open={excluindo}
        onOpenChange={(o) => !pendente && setExcluindo(o)}
        variant="destructive"
        title={`Excluir a visão “${v.ativa.nome}”?`}
        description="Só a visão sai. Nenhum título é alterado."
        confirmLabel="Excluir"
        pending={pendente}
        onConfirm={excluir}
      />
    </div>
  );
}

const TEXTOS = {
  nova: { titulo: "Nova visão", descricao: "Começa com as colunas padrão, em aberto e sem outros filtros." },
  salvar_como: { titulo: "Salvar como nova visão", descricao: "Guarda as colunas, os filtros, a ordem e a exibição. Só você vê." },
  renomear: { titulo: "Renomear visão", descricao: "O nome aparece só para você." },
} as const;

function NomeDaVisao({
  pedido,
  v,
  onFechar,
  aviso,
  onNova,
}: {
  pedido: NonNullable<PedidoDeNome>;
  v: Visoes;
  onFechar: () => void;
  aviso: (texto: string) => void;
  onNova: () => void;
}) {
  const [nome, setNome] = React.useState(
    pedido.acao === "renomear" ? v.ativa.nome : pedido.acao === "salvar_como" ? `${v.ativa.nome} (minha)`.slice(0, 40) : "",
  );
  const [erro, setErro] = React.useState<string | null>(null);
  const [pendente, setPendente] = React.useState(false);
  const limpo = nome.trim();
  const repetido = v.visoes.some(
    (x) => normalizar(x.nome) === normalizar(limpo) && !(pedido.acao === "renomear" && x.id === v.ativa.id),
  );

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!limpo || repetido || pendente) return;
    setPendente(true);
    setErro(null);
    const falha =
      pedido.acao === "renomear"
        ? await v.renomear(limpo)
        : pedido.acao === "nova"
          ? await v.criar(limpo, CONFIG_PADRAO, false)
          : await v.criar(limpo, pedido.config ?? v.config, true);
    setPendente(false);
    if (falha) {
      setErro(falha);
      return;
    }
    onFechar();
    aviso(pedido.acao === "renomear" ? "Visão renomeada." : `Visão “${limpo}” salva.`);
    if (pedido.acao === "nova") onNova();
  }

  const problema = repetido ? "Já existe uma visão com esse nome." : erro;
  return (
    <Dialog open onOpenChange={(o) => !o && !pendente && onFechar()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={confirmar} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{TEXTOS[pedido.acao].titulo}</DialogTitle>
            <DialogDescription>{TEXTOS[pedido.acao].descricao}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Input
              autoFocus
              value={nome}
              maxLength={40}
              onChange={(e) => setNome(e.target.value)}
              onFocus={(e) => e.target.select()}
              placeholder="Nome da visão"
              aria-label="Nome da visão"
            />
            {problema && (
              <p role="alert" className="text-xs text-california-red">
                {problema}
              </p>
            )}
          </div>
          <DialogFooter className="gap-2">
            <button
              type="button"
              onClick={onFechar}
              disabled={pendente}
              className="rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold hover:bg-accent disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!limpo || repetido || pendente}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red-hover disabled:opacity-50"
            >
              {pendente && <Loader2 className="h-4 w-4 animate-spin" />}
              Salvar
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
