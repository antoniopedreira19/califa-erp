"use client";

/**
 * Carregar no Flash (decisão 344): um PIX para a Carteira Flash paga vários
 * títulos (verbas de PP e avulsas administrativas). No extrato do banco
 * aparece uma saída só, que casa com a carga; as baixas ficam na conta Flash
 * e nunca entram na conciliação do banco. A sobra fica na carga e paga os
 * próximos títulos sem novo PIX.
 *
 * A carga se monta aqui dentro, com a lista própria: a seleção da lista de
 * títulos segue a regra de uma origem por lote (decisão 140), e a carga
 * mistura verba de PP com avulsa.
 */
import * as React from "react";
import { format } from "date-fns";
import { AlertTriangle, Loader2, Search, Wallet } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePicker } from "@/components/ui/date-picker";
import { MoneyInput } from "@/components/ui/money-input";
import { Combobox } from "@/components/ui/combobox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn } from "@/lib/utils";
import { hojeEmSaoPaulo, motivoForaDoFlash, r2, type CarteiraFlash } from "@/lib/financeiro/carteira-flash";
import type { PlanoContaSubtipo, PlanoContaTipo } from "@/lib/types";
import type { TituloRow } from "./titulos-pagar-list";
import { carregarNoFlash, lerCarteiraFlash } from "./actions-carga-flash";

export const moeda = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
const titulos = (n: number) => `${n} ${n === 1 ? "título" : "títulos"}`;
const pagos = (n: number) => `${titulos(n)} ${n === 1 ? "pago" : "pagos"}`;
const aberto = (r: TituloRow) => r2(r.valor - r.baixado);

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Todos os títulos da lista; o pop-up fica com os que entram no Flash. */
  linhas: TituloRow[];
  /** Os que já abrem marcados (vindos da seleção da lista). */
  iniciais: string[];
  nomesDasEmpresas: Record<string, string>;
  /** O plano de contas: o centro dos títulos ainda sem subtipo. */
  tipos: Pick<PlanoContaTipo, "id" | "codigo" | "nome" | "ativo">[];
  subtipos: Pick<PlanoContaSubtipo, "id" | "tipo_id" | "nome" | "ativo">[];
  onConcluido: (mensagem: string) => void;
}

export function CargaFlashDialog({ open, onOpenChange, ...resto }: Props) {
  const [ocupado, setOcupado] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!ocupado) onOpenChange(v); }}>
      <DialogContent className="flex max-h-[92vh] max-w-[960px] flex-col gap-0 overflow-hidden p-0">
        {open && <Carregador {...resto} ocupado={ocupado} setOcupado={setOcupado} onCancelar={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

type Interno = Omit<Props, "open" | "onOpenChange"> & {
  ocupado: boolean;
  setOcupado: (v: boolean) => void;
  onCancelar: () => void;
};

/** Lê a carteira (conta Flash, contas de origem e cargas) ao abrir. */
function Carregador(props: Interno) {
  const [carteira, setCarteira] = React.useState<CarteiraFlash | null | undefined>(undefined);
  const [erro, setErro] = React.useState<string | null>(null);
  React.useEffect(() => {
    let vivo = true;
    lerCarteiraFlash()
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setCarteira(r.carteira);
        else setErro(r.message);
      })
      .catch(() => vivo && setErro("Não foi possível ler a Carteira Flash. Feche e abra de novo."));
    return () => {
      vivo = false;
    };
  }, []);

  if (erro || carteira === null) {
    return (
      <div className="space-y-4 px-6 py-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-8">
            <Wallet className="h-5 w-5 text-california-red" />
            Carregar no Flash
          </DialogTitle>
          <DialogDescription>
            {erro ?? "Nenhuma conta está marcada como Carteira Flash. Marque a conta do Flash em Cadastros › Contas bancárias."}
          </DialogDescription>
        </DialogHeader>
      </div>
    );
  }
  if (carteira === undefined) {
    return (
      <div className="flex items-center gap-2 px-6 py-10 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Lendo a Carteira Flash…
      </div>
    );
  }
  return <Conteudo {...props} carteira={carteira} />;
}

/** O tipo dos pagamentos sem centro, como na baixa em lote. */
const CODIGO_TIPO_PAGAR = "02";

function Conteudo({ linhas, iniciais, nomesDasEmpresas, tipos, subtipos, carteira, ocupado, setOcupado, onConcluido, onCancelar }: Interno & { carteira: CarteiraFlash }) {
  const candidatas = React.useMemo(() => linhas.filter((r) => motivoForaDoFlash(r) === null), [linhas]);
  const empresasComTitulo = [...new Set(candidatas.map((r) => r.empresa_id))];
  const primeira = candidatas.find((r) => iniciais.includes(r.id))?.empresa_id ?? empresasComTitulo[0] ?? "";
  const [empresa, setEmpresa] = React.useState(primeira);
  const [marcados, setMarcados] = React.useState<Set<string>>(() => new Set(iniciais));
  const [busca, setBusca] = React.useState("");
  const [soMarcados, setSoMarcados] = React.useState(false);
  // Os que vieram marcados da lista abrem no topo; a ordem não muda com o
  // clique, para a linha não fugir do mouse.
  const [ordem] = React.useState(() => {
    const ini = new Set(iniciais);
    return [...candidatas.filter((r) => ini.has(r.id)), ...candidatas.filter((r) => !ini.has(r.id))].map((r) => r.id);
  });
  const porId = new Map(candidatas.map((r) => [r.id, r]));
  const daEmpresa = ordem.flatMap((id) => {
    const r = porId.get(id);
    return r && r.empresa_id === empresa ? [r] : [];
  });
  const termo = busca.trim().toLowerCase();
  const visiveis = daEmpresa.filter(
    (r) =>
      (!soMarcados || marcados.has(r.id)) &&
      (!termo || `${r.origem_label} ${r.descricao} ${r.fornecedor_nome} ${r.job_codigo} ${r.job_nome}`.toLowerCase().includes(termo)),
  );
  const escolhidas = daEmpresa.filter((r) => marcados.has(r.id));
  const total = r2(escolhidas.reduce((s, r) => s + aberto(r), 0));
  // Sem subtipo (o normal da PP), o título usa o centro escolhido aqui.
  const semCentro = escolhidas.filter((r) => !r.plano_conta_subtipo_id);
  const tipoPagar = tipos.find((t) => t.ativo && t.codigo === CODIGO_TIPO_PAGAR) ?? null;
  const subtiposPagar = tipoPagar ? subtipos.filter((s) => s.ativo && s.tipo_id === tipoPagar.id) : [];
  const [subtipoSaida, setSubtipoSaida] = React.useState("");

  const comSobra = carteira.cargas.filter((c) => c.sobra > 0).sort((a, b) => a.data.localeCompare(b.data));
  const [fonte, setFonte] = React.useState<string>("pix");
  const [conta, setConta] = React.useState(carteira.contasDeOrigem[0]?.id ?? "");
  const [data, setData] = React.useState("");
  // O valor do PIX acompanha o total até alguém digitar outro.
  const [valorDigitado, setValorDigitado] = React.useState<number | null>(null);
  const valor = valorDigitado ?? total;
  const [erro, setErro] = React.useState<string | null>(null);

  const carga = comSobra.find((c) => c.id === fonte) ?? null;
  const sobraDepois = carga ? r2(carga.sobra - total) : r2(valor - total);
  const hoje = hojeEmSaoPaulo();

  function alternar(id: string) {
    setMarcados((m) => {
      const n = new Set(m);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
    setErro(null);
  }
  const todosVisiveis = visiveis.length > 0 && visiveis.every((r) => marcados.has(r.id));
  function alternarTodos() {
    setMarcados((m) => {
      const n = new Set(m);
      visiveis.forEach((r) => (todosVisiveis ? n.delete(r.id) : n.add(r.id)));
      return n;
    });
    setErro(null);
  }

  async function confirmar() {
    if (escolhidas.length === 0) return setErro("Marque os títulos que esta carga paga.");
    if (semCentro.length > 0 && (!tipoPagar || !subtipoSaida)) return setErro("Escolha o subtipo do centro de custo dos pagamentos.");
    if (!carga) {
      if (!conta) return setErro("Escolha a conta de onde sai o PIX.");
      if (!data) return setErro("Escolha a data do PIX.");
      if (data > hoje) return setErro("A data do PIX não pode ser futura: lance a carga depois que o PIX sair.");
      if (valor < total) return setErro(`O PIX não cobre os títulos: faltam ${moeda(r2(total - valor))}.`);
    } else if (sobraDepois < 0) {
      return setErro(`A sobra da ${carga.codigo} não cobre os títulos.`);
    }
    setErro(null);
    setOcupado(true);
    try {
      const res = await carregarNoFlash({
        conta_flash_id: carteira.conta.id,
        conta_origem_id: carga ? null : conta,
        valor: carga ? null : valor,
        carga_id: carga?.id ?? null,
        // Pela sobra, os envios são de hoje.
        data: carga ? hoje : data,
        titulos: escolhidas.map((r) => ({ origem: r.origem as "pp" | "avulso", id: r.id })),
        centro_sem_subtipo: semCentro.length > 0 && tipoPagar ? { tipo_id: tipoPagar.id, subtipo_id: subtipoSaida } : null,
      });
      if (!res.ok) return setErro(res.message);
      onConcluido(
        carga
          ? `${pagos(escolhidas.length)} com a sobra da ${res.codigo}.`
          : `Carga ${res.codigo} criada: ${moeda(valor)} no Flash, ${pagos(escolhidas.length)}.`,
      );
    } catch (e) {
      console.error("[carga_flash]", e);
      setErro("A conexão caiu. Confira na Carteira Flash se a carga foi criada antes de tentar de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 pb-5 pt-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 pr-8">
            <Wallet className="h-5 w-5 text-california-red" />
            Carregar no Flash
          </DialogTitle>
          <DialogDescription>Um PIX só no extrato; cada título fica pago na {carteira.conta.nome}.</DialogDescription>
        </DialogHeader>

        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <h3 className="text-xs font-semibold">Títulos da carga</h3>
            {empresasComTitulo.length > 1 && (
              <div className="w-[220px]">
                <Select
                  value={empresa}
                  onValueChange={(id) => {
                    setEmpresa(id);
                    setMarcados(new Set());
                    setValorDigitado(null);
                    setErro(null);
                  }}
                  disabled={ocupado}
                >
                  <SelectTrigger className="h-8 text-[13px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {empresasComTitulo.map((id) => (
                      <SelectItem key={id} value={id}>
                        {nomesDasEmpresas[id] ?? id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="ml-auto flex overflow-hidden rounded-lg border border-border text-[12.5px]">
              {[
                { v: false, l: `Todos · ${daEmpresa.length}` },
                { v: true, l: `Marcados · ${escolhidas.length}` },
              ].map((o) => (
                <button
                  key={String(o.v)}
                  type="button"
                  aria-pressed={soMarcados === o.v}
                  onClick={() => setSoMarcados(o.v)}
                  className={cn("px-3 py-1.5 font-medium", soMarcados === o.v ? "bg-[#282828] text-white" : "bg-white hover:bg-accent")}
                >
                  {o.l}
                </button>
              ))}
            </div>
            <div className="relative w-[280px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Buscar título, pessoa ou job"
                aria-label="Buscar título, pessoa ou job"
                className="h-8 w-full rounded-lg border border-border bg-white pl-9 pr-3 text-[13px] outline-none focus:border-california-red"
              />
            </div>
          </div>
          <div className="relative max-h-[300px] overflow-auto rounded-xl border border-border">
            <table className="w-full min-w-[840px] table-fixed text-[13px]">
              <colgroup>
                <col className="w-[40px]" />
                <col />
                <col className="w-[220px]" />
                <col className="w-[96px]" />
                <col className="w-[124px]" />
              </colgroup>
              <thead className="sticky top-0 z-[1] bg-muted text-left text-[11px] uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="py-2 pl-3">
                    <input
                      type="checkbox"
                      aria-label="Marcar todos os visíveis"
                      checked={todosVisiveis}
                      onChange={alternarTodos}
                      disabled={ocupado || visiveis.length === 0}
                      className="h-4 w-4 cursor-pointer accent-california-red"
                    />
                  </th>
                  <th className="px-3 py-2 font-semibold">Título · quem recebe</th>
                  <th className="px-3 py-2 font-semibold">Job</th>
                  <th className="px-3 py-2 font-semibold">Prevista</th>
                  <th className="px-3 py-2 text-right font-semibold">Valor</th>
                </tr>
              </thead>
              <tbody>
                {visiveis.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-muted-foreground">
                      {termo ? "Nada encontrado." : soMarcados ? "Nenhum marcado." : "Nenhuma verba ou avulsa a pagar."}
                    </td>
                  </tr>
                )}
                {visiveis.map((r) => {
                  const marcado = marcados.has(r.id);
                  return (
                    <tr
                      key={r.id}
                      onClick={() => !ocupado && alternar(r.id)}
                      className={cn("cursor-pointer border-t border-border align-top", marcado ? "bg-california-red/[0.04]" : "hover:bg-accent/50")}
                    >
                      <td className="py-2 pl-3">
                        <input
                          type="checkbox"
                          aria-label={`Marcar ${r.origem_label}`}
                          checked={marcado}
                          onChange={() => alternar(r.id)}
                          onClick={(e) => e.stopPropagation()}
                          disabled={ocupado}
                          className="h-4 w-4 cursor-pointer accent-california-red"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <TruncateTooltip linhas={2} text={`${r.origem_label} · ${r.descricao}`} />
                        {r.fornecedor_nome !== "—" && <TruncateTooltip className="text-xs text-muted-foreground" text={r.fornecedor_nome} />}
                      </td>
                      <td className="px-3 py-2">
                        {r.job_codigo !== "—" ? (
                          <TruncateTooltip linhas={2} text={`${r.job_codigo} · ${r.job_nome}`} />
                        ) : (
                          <span className="text-muted-foreground">Administrativo</span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 tabular-nums">{br(r.data_pagamento)}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums">{moeda(aberto(r))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="text-[12.5px] text-muted-foreground">
            {escolhidas.length === 0 ? (
              "Nenhum marcado."
            ) : (
              <>
                {titulos(escolhidas.length)} · <strong className="font-mono font-semibold text-foreground">{moeda(total)}</strong>
              </>
            )}
          </p>
        </section>

        {semCentro.length > 0 && (
          <div className="space-y-1">
            <label className="text-xs font-semibold">
              Centro de custo dos pagamentos <span className="text-california-red">*</span>
            </label>
            <div className="grid max-w-[620px] grid-cols-2 gap-2">
              <div className="flex h-9 items-center rounded-lg border border-border bg-muted/40 px-3 text-sm text-muted-foreground">
                {tipoPagar ? `${tipoPagar.codigo} · ${tipoPagar.nome}` : "—"}
              </div>
              <Combobox
                items={subtiposPagar.map((s) => ({ value: s.id, label: s.nome }))}
                value={subtipoSaida || null}
                onChange={(v) => {
                  setSubtipoSaida(v ?? "");
                  setErro(null);
                }}
                placeholder="Subtipo..."
                buscaPlaceholder="Escreva o nome do subtipo"
                disabled={ocupado || subtiposPagar.length === 0}
              />
            </div>
            <p className="text-[11px] text-muted-foreground">
              {semCentro.length === escolhidas.length
                ? `O mesmo subtipo para ${semCentro.length === 1 ? "o pagamento" : `os ${semCentro.length} pagamentos`}.`
                : `O mesmo subtipo para ${semCentro.length === 1 ? "o pagamento" : `os ${semCentro.length} pagamentos`} sem centro de custo; os outros usam o que já têm.`}
            </p>
          </div>
        )}

        <fieldset className="space-y-2">
          <legend className="mb-2 text-xs font-semibold">De onde sai o dinheiro</legend>
          <Opcao ativo={fonte === "pix"} onClick={() => { setFonte("pix"); setErro(null); }} disabled={ocupado}>
            <span className="font-semibold">Novo PIX para o Flash</span>
          </Opcao>
          {comSobra.map((c) => {
            const cobre = c.sobra >= total;
            return (
              <Opcao key={c.id} ativo={fonte === c.id} disabled={ocupado || !cobre} onClick={() => { setFonte(c.id); setErro(null); }}>
                <span className="font-semibold">Sobra da {c.codigo}</span>
                <span className="text-muted-foreground">
                  {" "}· PIX de {br(c.data)} · sobra <strong className="font-mono font-semibold text-foreground">{moeda(c.sobra)}</strong>
                  {!cobre && " · não cobre os marcados"}
                </span>
              </Opcao>
            );
          })}
        </fieldset>

        {!carga && (
          <div className="grid grid-cols-[1fr_200px_200px] gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">
                Conta de origem <span className="text-california-red">*</span>
              </label>
              <Select value={conta} onValueChange={setConta} disabled={ocupado}>
                <SelectTrigger>
                  <SelectValue placeholder="Escolha a conta" />
                </SelectTrigger>
                <SelectContent>
                  {carteira.contasDeOrigem.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="data_carga_flash" className="text-xs font-semibold">
                Data do PIX <span className="text-california-red">*</span>
              </label>
              <DatePicker
                id="data_carga_flash"
                name="data_carga_flash"
                disabled={ocupado}
                dateDisabled={(d) => format(d, "yyyy-MM-dd") > hoje}
                onDateChange={(d) => {
                  setData(d ? format(d, "yyyy-MM-dd") : "");
                  setErro(null);
                }}
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="valor_carga_flash" className="text-xs font-semibold">
                Valor do PIX <span className="text-california-red">*</span>
              </label>
              <MoneyInput id="valor_carga_flash" value={valor} disabled={ocupado} onValueChange={(v) => { setValorDigitado(v); setErro(null); }} />
            </div>
          </div>
        )}

        <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-border text-[13px]">
          <Resumo rotulo={carga ? `Sai da sobra da ${carga.codigo}` : "PIX para o Flash"} valor={carga ? total : valor} />
          <Resumo rotulo="Pago nos títulos" valor={total} />
          <Resumo rotulo="Fica de sobra na carga" valor={sobraDepois} alerta={sobraDepois < 0} />
        </div>

        {!carga && sobraDepois > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[13px] text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{moeda(sobraDepois)} ficam na carga para os próximos títulos.</span>
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-end gap-3 border-t border-border bg-card px-6 py-4">
        {erro && (
          <p role="alert" className="mr-auto text-sm text-red-700">
            {erro}
          </p>
        )}
        <button type="button" onClick={onCancelar} disabled={ocupado} className="rounded-xl border border-border bg-white px-4 py-2 text-sm font-medium hover:bg-accent disabled:opacity-50">
          Cancelar
        </button>
        <button
          type="button"
          onClick={confirmar}
          disabled={ocupado}
          className="inline-flex items-center gap-2 whitespace-nowrap rounded-xl bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red/90 disabled:opacity-70"
        >
          {ocupado ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wallet className="h-4 w-4" />}
          {ocupado ? "Salvando…" : carga ? `Pagar com a sobra da ${carga.codigo}` : `Carregar ${moeda(valor)} no Flash`}
        </button>
      </div>
    </>
  );
}

function Opcao({ ativo, disabled, onClick, children }: { ativo: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={ativo}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left text-[13px] transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        ativo ? "border-california-red bg-california-red/5" : "border-border bg-white hover:bg-accent",
      )}
    >
      <span className={cn("grid h-4 w-4 shrink-0 place-items-center rounded-full border", ativo ? "border-california-red" : "border-muted-foreground/40")}>
        {ativo && <span className="h-2 w-2 rounded-full bg-california-red" />}
      </span>
      <span>{children}</span>
    </button>
  );
}

function Resumo({ rotulo, valor, alerta }: { rotulo: string; valor: number; alerta?: boolean }) {
  return (
    <div className="border-r border-border px-4 py-3 last:border-r-0">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{rotulo}</p>
      <p className={cn("mt-0.5 font-mono text-[15px] font-semibold tabular-nums", alerta && "text-red-700")}>{moeda(valor)}</p>
    </div>
  );
}
