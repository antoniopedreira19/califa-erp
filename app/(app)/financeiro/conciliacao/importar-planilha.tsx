"use client";

/**
 * "Importar planilha" da Movimentação (decisão 374): o modelo do Excel, a
 * prévia com o que vai acontecer em cada linha e a gravação de uma vez só.
 * Nada é gravado antes do "Importar".
 */

import * as React from "react";
import { AlertTriangle, ArrowLeftRight, Download, FileSpreadsheet, Loader2, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Combobox } from "@/components/ui/combobox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TruncateTooltip } from "@/components/ui/truncate-tooltip";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import {
  carregarParaImportar,
  compararComOSistema,
  importarMovimentacoes,
  type ItemParaImportar,
  type ParaImportar,
  type ParteDoCadastro,
} from "./actions-importar";
import { abrirPlanilha, gerarModelo } from "./importar-modelo";
import {
  COLUNAS,
  FORMAS,
  TD,
  faltaNaLinha,
  lerPlanilha,
  regionaisDa,
  semAcento,
  servePara,
  type Achado,
  type LinhaDaPlanilha,
  type ListasDaPlanilha,
} from "./importar-regras";

type Item = LinhaDaPlanilha & {
  achado: Achado | null;
  cadastro: ParteDoCadastro | null;
  vai: boolean;
  /** "É outro": cria mesmo com um parecido no sistema. */
  criarMesmo: boolean;
};
type Situacao = "criar" | "transferir" | "baixar" | "existe" | "falta";
type Filtro = "todas" | Situacao;

const SEM_LISTAS: ListasDaPlanilha = { centros: [], empresas: [], contas: [] };
/** Quantas linhas da prévia aparecem por vez: cada uma tem três listas. */
const POR_VEZ = 100;

const cor = (v: number) => (v < 0 ? "text-california-red" : "text-emerald-700");
const numero = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const r2 = (v: number) => Math.round(v * 100) / 100;

/** O título em aberto que a linha paga; nulo quando ela cria um novo. */
const tituloDa = (i: Item) => (i.achado?.tipo === "titulo" && !i.criarMesmo ? i.achado : null);

function situacaoDa(i: Item, listas: ListasDaPlanilha): Situacao {
  if (i.erros.length) return "falta";
  if (i.achado?.tipo === "lancado" && !i.criarMesmo) return "existe";
  const titulo = tituloDa(i);
  if (faltaNaLinha(i, listas, titulo).length) return "falta";
  return titulo ? "baixar" : i.conta ? "transferir" : "criar";
}

export function ImportarPlanilhaDialog({ contaId, contaNome, onFechar, onImportou }: {
  contaId: string;
  contaNome: string;
  onFechar: () => void;
  onImportou: (mensagem: string) => void;
}) {
  const [base, setBase] = React.useState<ParaImportar | null>(null);
  const [itens, setItens] = React.useState<Item[] | null>(null);
  const [saldoHoje, setSaldoHoje] = React.useState(0);
  const [arquivo, setArquivo] = React.useState("");
  // Um número por arquivo lido: o banco não grava o mesmo duas vezes.
  const [lote, setLote] = React.useState("");
  const [erro, setErro] = React.useState<string | null>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const [sobre, setSobre] = React.useState(false);
  const [filtro, setFiltro] = React.useState<Filtro>("todas");
  const [mostrar, setMostrar] = React.useState(POR_VEZ);
  const [conciliar, setConciliar] = React.useState(true);
  const [vazios, setVazios] = React.useState({ centro: "", empresa: "", regional: "" });
  const campo = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    let vivo = true;
    carregarParaImportar(contaId)
      .then((r) => {
        if (!vivo) return;
        if (r.ok) setBase(r);
        else setErro(r.erro);
      })
      .catch(() => vivo && setErro("Não foi possível abrir a importação. Feche e abra de novo."));
    return () => {
      vivo = false;
    };
  }, [contaId]);

  const listas = base?.listas ?? SEM_LISTAS;
  const situacao = (i: Item) => situacaoDa(i, listas);

  async function receber(f: File | undefined) {
    if (!f || !base || ocupado) return;
    if (!/\.xlsx$/i.test(f.name)) return setErro("O arquivo precisa ser Excel (.xlsx).");
    setErro(null);
    setOcupado(true);
    try {
      const celulas = await abrirPlanilha(await f.arrayBuffer()).catch(() => null);
      if (!celulas) return setErro("Não foi possível ler o arquivo. Salve como Excel (.xlsx) e tente de novo.");
      const lido = lerPlanilha(celulas, listas, base);
      if (!lido.ok) return setErro(lido.erro);
      const r = await compararComOSistema({
        contaId,
        linhas: lido.linhas.filter((l) => !l.erros.length).map(({ n, data, valor, parte }) => ({ n, data, valor, parte: parte.slice(0, 300) })),
      });
      if (!r.ok) return setErro(r.erro);
      setItens(
        lido.linhas.map((l) => ({
          ...l,
          achado: r.achados[l.n] ?? null,
          cadastro: r.partes[l.n] ?? null,
          criarMesmo: false,
          vai: r.achados[l.n]?.tipo !== "lancado",
        })),
      );
      setSaldoHoje(r.saldoHoje);
      setLote(crypto.randomUUID());
      setArquivo(f.name);
      setFiltro("todas");
      setMostrar(POR_VEZ);
    } catch {
      setErro("Não foi possível comparar com o sistema. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  async function baixarModelo() {
    if (!base) return;
    setErro(null);
    setOcupado(true);
    try {
      const url = URL.createObjectURL(await gerarModelo(listas));
      const a = document.createElement("a");
      a.href = url;
      a.download = "modelo-movimentacoes.xlsx";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setErro("Não foi possível gerar o modelo. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  const mudar = (n: number, p: Partial<Item>) => setItens((xs) => xs!.map((x) => (x.n === n ? { ...x, ...p } : x)));
  const todos = itens ?? [];
  const conta = (s: Situacao) => todos.filter((i) => situacao(i) === s).length;
  const filtradas = todos.filter((i) => filtro === "todas" || situacao(i) === filtro);
  const visiveis = filtradas.slice(0, mostrar);
  const vao = todos.filter((i) => i.vai && !["existe", "falta"].includes(situacao(i)));
  const presas = todos.filter((i) => i.vai && situacao(i) === "falta").length;
  const soma = (f: (v: number) => boolean) => vao.filter((i) => f(i.valor)).reduce((s, i) => s + i.valor, 0);
  const [entram, saem] = [r2(soma((v) => v > 0)), r2(soma((v) => v < 0))];
  const comVazio = todos.filter((i) => i.vai && !i.conta && !i.erros.length && (!i.achado || i.criarMesmo) && (!i.centro || !i.empresa || !i.regional));
  const nomesDasEmpresas = listas.empresas.map((e) => e.nome);
  const regionaisDe = (e: string) => regionaisDa(e, listas);
  const centrosPara = (valor: number) => listas.centros.filter((c) => servePara(c, valor)).map((c) => ({ value: c.rotulo, label: c.rotulo }));
  const [centrosDeEntrada, centrosDeSaida] = [centrosPara(1), centrosPara(-1)];

  function preencher() {
    const alvo = new Set(comVazio.map((i) => i.n));
    setItens((xs) =>
      xs!.map((i) => {
        if (!alvo.has(i.n)) return i;
        const empresa = i.empresa || vazios.empresa;
        const regional = i.regional || (regionaisDe(empresa).includes(vazios.regional) ? vazios.regional : "");
        const centro = listas.centros.find((c) => c.rotulo === vazios.centro);
        return { ...i, empresa, regional, centro: i.centro || (centro && servePara(centro, i.valor) ? centro.rotulo : "") };
      }),
    );
  }

  function paraGravar(i: Item): ItemParaImportar {
    const base = { n: i.n, data: i.data, valor: i.valor, descricao: i.descricao };
    const centro = listas.centros.find((c) => c.rotulo === i.centro);
    const forma = FORMAS[i.forma || "Transferência"];
    const titulo = tituloDa(i);
    if (titulo) return { ...base, acao: "baixar", chave: titulo.chave, forma, tipoId: centro?.tipoId ?? null, subtipoId: centro?.subtipoId ?? null };
    if (i.conta) return { ...base, acao: "transferir", contaId: listas.contas.find((c) => c.nome === i.conta)!.id };
    const empresa = listas.empresas.find((e) => e.nome === i.empresa)!;
    // Fora do cadastro, o nome não se perde: vai na descrição.
    const comNome = i.parte && !i.cadastro && !semAcento(i.descricao).includes(semAcento(i.parte));
    return {
      ...base,
      acao: "criar",
      descricao: (comNome ? `${i.descricao} · ${i.parte}` : i.descricao).slice(0, 500),
      tipoId: centro!.tipoId,
      subtipoId: centro!.subtipoId,
      empresaId: empresa.id,
      regional: i.regional === TD ? "td" : empresa.regionais.find((r) => r.nome === i.regional)!.id,
      forma,
      fornecedorId: i.cadastro?.tipo === "fornecedor" ? i.cadastro.id : null,
      clienteId: i.cadastro?.tipo === "cliente" ? i.cadastro.id : null,
    };
  }

  async function importar() {
    setOcupado(true);
    setErro(null);
    try {
      const r = await importarMovimentacoes({ contaId, lote, conciliar, itens: vao.map(paraGravar) });
      if (r.ok) return onImportou(r.mensagem);
      setErro(r.erro);
    } catch {
      setErro("A conexão caiu. Clique em Importar de novo: se já gravou, o sistema avisa e não repete.");
    }
    setOcupado(false);
  }

  const CHIPS: Array<[Filtro, string]> = [["todas", "Todas"], ["criar", "Criar"], ["transferir", "Transferência"], ["baixar", "Dar baixa"], ["existe", "Já lançadas"], ["falta", "Falta preencher"]];
  return (
    <Dialog open onOpenChange={(o) => !o && !ocupado && onFechar()}>
      <DialogContent className={cn("flex max-h-[92vh] flex-col overflow-hidden", itens ? "max-w-[1400px]" : "max-w-4xl")}>
        <DialogHeader>
          <DialogTitle className="pr-8">Importar planilha · {contaNome}</DialogTitle>
          <DialogDescription>{itens ? `${arquivo} · confira antes de importar. Nada foi gravado ainda.` : "Cada linha da planilha vira um lançamento já pago nesta conta."}</DialogDescription>
        </DialogHeader>

        {!itens ? (
          <div className="min-h-0 space-y-4 overflow-y-auto">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col items-start gap-3 rounded-xl border border-border p-4">
                <p className="text-sm font-semibold">1. Preencha o modelo</p>
                <p className="text-xs text-muted-foreground">As listas de centro, empresa, regional e conta já vêm prontas no Excel.</p>
                <Button type="button" variant="outline" disabled={!base || ocupado} onClick={baixarModelo} className="mt-auto"><Download className="mr-2 h-4 w-4" />Baixar modelo</Button>
              </div>
              <div
                onDragOver={(e) => { e.preventDefault(); setSobre(true); }}
                onDragLeave={() => setSobre(false)}
                onDrop={(e) => { e.preventDefault(); setSobre(false); void receber(e.dataTransfer.files[0]); }}
                className={cn("flex flex-col items-start gap-3 rounded-xl border border-dashed p-4", sobre ? "border-california-red bg-red-50" : "border-border")}
              >
                <p className="text-sm font-semibold">2. Envie preenchido</p>
                <p className="text-xs text-muted-foreground">Arraste o arquivo para cá ou escolha no computador (.xlsx).</p>
                <input ref={campo} type="file" accept=".xlsx" className="hidden" aria-label="Planilha preenchida" onChange={(e) => { void receber(e.target.files?.[0]); e.target.value = ""; }} />
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button type="button" disabled={!base || ocupado} onClick={() => campo.current?.click()}>{ocupado || (!base && !erro) ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}Escolher arquivo</Button>
                </div>
              </div>
            </div>
            {erro && <p role="alert" className="text-xs text-california-red">{erro}</p>}
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full table-fixed text-xs">
                <colgroup><col style={{ width: 160 }} /><col style={{ width: 130 }} /><col /><col style={{ width: 200 }} /></colgroup>
                <thead className="bg-muted/50 text-left text-[10px] uppercase text-muted-foreground"><tr>{["Coluna", "Obrigatória", "Como preencher", "Exemplo"].map((t) => <th key={t} className="px-3 py-2 font-semibold">{t}</th>)}</tr></thead>
                <tbody>
                  {COLUNAS.map((c) => (
                    <tr key={c.nome} className="border-t border-border">
                      <td className="px-3 py-1.5 font-semibold">{c.nome}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{c.obrigatoria}</td>
                      <td className="px-3 py-1.5">{c.como}</td>
                      <td className="px-3 py-1.5 text-muted-foreground">{c.exemplo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-muted-foreground">* Pode deixar em branco e preencher na próxima tela, várias linhas de uma vez.</p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2">
              {CHIPS.filter(([k]) => k === "todas" || conta(k as Situacao) > 0).map(([k, t]) => (
                <button key={k} type="button" aria-pressed={filtro === k} onClick={() => { setFiltro(k); setMostrar(POR_VEZ); }} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", filtro === k ? "border-foreground bg-foreground text-white" : k === "falta" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-border bg-white")}>
                  {t} · {k === "todas" ? todos.length : conta(k as Situacao)}
                </button>
              ))}
            </div>
            {comVazio.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <span className="font-medium">Preencher os vazios de {comVazio.length} {comVazio.length === 1 ? "linha" : "linhas"}:</span>
                <div className="w-72"><Combobox larguraLista="w-[380px]" ariaLabel="Centro de custo dos vazios" className="h-9 text-xs" placeholder="Centro de custo" items={centrosDeEntrada} value={vazios.centro || null} onChange={(v) => setVazios({ ...vazios, centro: v ?? "" })} /></div>
                <Escolha rotulo="Empresa dos vazios" vazio="Empresa" valor={vazios.empresa} opcoes={nomesDasEmpresas} onChange={(v) => setVazios({ ...vazios, empresa: v, regional: regionaisDe(v).includes(vazios.regional) ? vazios.regional : "" })} className="w-44" />
                <Escolha rotulo="Regional dos vazios" vazio="Regional" valor={vazios.regional} opcoes={regionaisDe(vazios.empresa)} onChange={(v) => setVazios({ ...vazios, regional: v })} className="w-32" />
                <Button type="button" size="sm" variant="outline" disabled={!vazios.centro && !vazios.empresa && !vazios.regional} onClick={preencher}>Preencher</Button>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-border">
              <table className="w-full min-w-[1240px] table-fixed text-xs">
                <colgroup>{[36, 88, null, 104, 262, 164, 126, 262].map((w, i) => <col key={i} style={w ? { width: w } : undefined} />)}</colgroup>
                <thead className="sticky top-0 z-10 bg-[#f5f5f5] text-left text-[10px] uppercase text-muted-foreground">
                  <tr>{["", "Data", "Descrição", "Valor", "Centro de custo", "Empresa", "Regional", "O que vai acontecer"].map((t, i) => <th key={i} className={cn("px-2 py-2 font-semibold", i === 3 && "text-right")}>{t}</th>)}</tr>
                </thead>
                <tbody>
                  {visiveis.map((i) => {
                    const s = situacao(i);
                    const titulo = tituloDa(i);
                    const semCentro = titulo !== null && !titulo.bloqueio && !titulo.centro;
                    const edita = !i.erros.length && !i.conta && (!i.achado || i.criarMesmo);
                    const travada = i.erros.length > 0 || s === "existe";
                    return (
                      <tr key={i.n} className={cn("border-t border-border align-middle", (!i.vai || s === "existe") && "bg-muted/30 text-muted-foreground", i.vai && s === "falta" && "bg-amber-50/60")}>
                        <td className="px-2 text-center"><input type="checkbox" className="h-4 w-4 accent-[#E74B56]" aria-label={`Importar a linha ${i.n}`} disabled={travada} checked={i.vai && !travada} onChange={() => mudar(i.n, { vai: !i.vai })} /></td>
                        <td className="px-2 py-2 tabular-nums">{i.data ? formatDate(i.data) : "—"}</td>
                        <td className="px-2 py-2"><TruncateTooltip text={i.descricao || "—"} linhas={2} />{i.parte && <Parte i={i} cria={edita} />}</td>
                        <td className={cn("px-2 py-2 text-right font-mono tabular-nums", i.vai && s !== "existe" && cor(i.valor))}>{i.valor ? numero(i.valor) : "—"}</td>
                        {edita ? (
                          <>
                            <td className="px-1.5 py-1"><Combobox larguraLista="w-[380px]" ariaLabel={`Centro de custo da linha ${i.n}`} className="h-9 px-2 text-xs" placeholder="Escolha" items={i.valor > 0 ? centrosDeEntrada : centrosDeSaida} value={i.centro || null} onChange={(v) => mudar(i.n, { centro: v ?? "" })} /></td>
                            <td className="px-1.5 py-1"><Escolha rotulo={`Empresa da linha ${i.n}`} valor={i.empresa} opcoes={nomesDasEmpresas} onChange={(v) => mudar(i.n, { empresa: v, regional: regionaisDe(v).includes(i.regional) ? i.regional : "" })} /></td>
                            <td className="px-1.5 py-1"><Escolha rotulo={`Regional da linha ${i.n}`} valor={i.regional} opcoes={regionaisDe(i.empresa)} onChange={(v) => mudar(i.n, { regional: v })} /></td>
                          </>
                        ) : semCentro ? (
                          <>
                            <td className="px-1.5 py-1"><Combobox larguraLista="w-[380px]" ariaLabel={`Centro de custo da linha ${i.n}`} className="h-9 px-2 text-xs" placeholder="Escolha" items={i.valor > 0 ? centrosDeEntrada : centrosDeSaida} value={i.centro || null} onChange={(v) => mudar(i.n, { centro: v ?? "" })} /></td>
                            <td colSpan={2} className="px-3 text-muted-foreground">As do título</td>
                          </>
                        ) : (
                          <td colSpan={3} className="px-3 text-muted-foreground">{i.erros.length ? "Corrija na planilha e envie de novo" : i.conta && !i.achado ? "Entre contas: sem centro de custo" : titulo && !titulo.bloqueio ? "Continua o centro do título" : "—"}</td>
                        )}
                        <td className="px-2 py-1.5">
                          <Destino i={i} s={s} falta={s === "falta" ? faltaNaLinha(i, listas, titulo) : []} />
                          {i.achado && !i.erros.length && (
                            <button type="button" className="mt-0.5 text-[11px] font-medium text-california-red hover:underline" onClick={() => mudar(i.n, { criarMesmo: !i.criarMesmo, vai: !i.criarMesmo || i.achado?.tipo === "titulo" })}>
                              {i.criarMesmo ? (i.achado.tipo === "titulo" ? "Voltar a dar baixa no título" : "Não criar: já está lançado") : "É outro: criar lançamento novo"}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {filtradas.length > visiveis.length && (
                <button type="button" onClick={() => setMostrar((n) => n + POR_VEZ)} className="w-full border-t border-border py-2.5 text-xs font-medium text-california-red hover:bg-muted">
                  Mostrar mais {Math.min(POR_VEZ, filtradas.length - visiveis.length)} de {filtradas.length - visiveis.length}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
              <span>Entram <b className="font-mono text-emerald-700">{formatCurrency(entram)}</b></span>
              <span>Saem <b className="font-mono text-california-red">{formatCurrency(Math.abs(saem))}</b></span>
              <span>Saldo no sistema: {formatCurrency(saldoHoje)} → <b className="font-mono">{formatCurrency(saldoHoje + entram + saem)}</b></span>
              <label className="ml-auto flex cursor-pointer items-center gap-2"><input type="checkbox" className="h-4 w-4 accent-[#E74B56]" checked={conciliar} onChange={(e) => setConciliar(e.target.checked)} />Já marcar como conciliados</label>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" disabled={ocupado} onClick={() => { setItens(null); setErro(null); }}>Trocar arquivo</Button>
              <span role="alert" className="text-xs text-california-red">{erro}</span>
              {!erro && presas > 0 && <span className="text-xs text-amber-800">{presas === 1 ? "1 linha fica de fora" : `${presas} linhas ficam de fora`} até preencher ou corrigir.</span>}
              <Button type="button" variant="outline" className="ml-auto" disabled={ocupado} onClick={onFechar}>Cancelar</Button>
              <Button type="button" disabled={ocupado || vao.length === 0} onClick={importar}>{ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Importar {vao.length}</Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Escolha({ rotulo, valor, opcoes, onChange, vazio = "Escolha", className }: { rotulo: string; valor: string; opcoes: string[]; onChange: (v: string) => void; vazio?: string; className?: string }) {
  return (
    <Select value={valor} onValueChange={onChange}>
      <SelectTrigger aria-label={rotulo} className={cn("h-9 bg-white px-2 text-xs", className)}><SelectValue placeholder={vazio} /></SelectTrigger>
      <SelectContent>{opcoes.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
    </Select>
  );
}

/** O fornecedor ou o cliente da linha, e se ele está no cadastro. */
function Parte({ i, cria }: { i: Item; cria: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
      <TruncateTooltip text={i.cadastro?.nome ?? i.parte} />
      {cria && !i.cadastro && <span className="shrink-0 font-medium text-amber-800">fora do cadastro: entra só o nome</span>}
    </span>
  );
}

function Destino({ i, s, falta }: { i: Item; s: Situacao; falta: string[] }) {
  if (s === "falta") return <span className="flex items-start gap-1.5 font-medium text-amber-800"><AlertTriangle className="mt-px h-3.5 w-3.5 shrink-0" />{falta.join(". ")}</span>;
  if (s === "existe") return <span className="block">Já lançado em {formatDate(i.achado!.data)}<TruncateTooltip text={i.achado!.descricao} className="text-[11px]" /></span>;
  if (s === "baixar") return <span className="block font-medium text-blue-800">Dar baixa no título em aberto<TruncateTooltip text={i.achado!.descricao} className="text-[11px] font-normal text-muted-foreground" /></span>;
  if (s === "transferir") return <span className="flex items-start gap-1.5 font-medium"><ArrowLeftRight className="mt-px h-3.5 w-3.5 shrink-0" />{i.valor < 0 ? "Transferir para" : "Receber de"} {i.conta}</span>;
  return <span className="flex items-center gap-1.5 font-medium text-emerald-700"><Plus className="h-3.5 w-3.5 shrink-0" />Criar lançamento</span>;
}

export function BotaoImportar({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-white px-4 py-2 text-sm font-semibold transition-colors hover:bg-muted">
      <FileSpreadsheet className="h-4 w-4" />Importar planilha
    </button>
  );
}
