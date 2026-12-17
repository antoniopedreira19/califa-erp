"use client";

/**
 * As peças do cronograma de impostos por tributo (decisão 318), no bloco
 * "Impostos · cronograma de recolhimento" da abertura:
 *
 *   - o cabeçalho de cada nota prevista, com o mês de faturamento, que
 *     recolhe as linhas dela (17/12/2026);
 *   - o tributo ao lado da data e a regra do vencimento embaixo dela;
 *   - a linha do IRPJ e a da CSLL, com as 3 cotas lado a lado (o modo C do
 *     protótipo de 14/12/2026). O dado continua uma linha por cota: é a
 *     tela que junta.
 *
 * 16/12/2026: toda nota nasce sem mês ("Selecione o mês") e sem datas,
 * também a do job mensal (17/12/2026: o mês de faturamento nem sempre é o
 * da parcela), e o calendário de cada tributo só deixa escolher os dias em
 * que ele vence.
 * 17/12/2026: o percentual de cada imposto é sobre o valor da NOTA: cada
 * nota soma a alíquota (19,53%), e o job também.
 */
import * as React from "react";
import { AlertTriangle, Check, ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn, formatCurrency } from "@/lib/utils";
import { dataBr, proximoMes } from "@/lib/fiscal/datas";
import {
  ROTULO_DO_TRIBUTO,
  emTresCotas,
  mesCurtoDaNota,
  type TributoDaPrevisao,
} from "@/lib/calculos/impostos-por-tributo";

/** O que a tela sabe de cada linha de imposto. */
export interface LinhaDeImpostoNaTela {
  id: string;
  data: string;
  valorTexto: string;
  origem: string | null;
  tributo?: TributoDaPrevisao | null;
  cota?: number | null;
  nota?: number | null;
  /** A regra do vencimento sugerido e a data que ela dá (só na sugestão). */
  regra?: string | null;
  motivo?: string | null;
  dataDaRegra?: string | null;
  /** A regra que a data escolhida cumpre ("dia 10 do mês seguinte · São
   *  Paulo, Fortaleza"), quando ela não é a sugerida. */
  regraDaData?: string | null;
}

/** O que o calendário de cada tributo recebe: os dias que ele aceita. */
export interface DiasDoTributo {
  desabilitado?: (d: Date) => boolean;
  legenda?: string | null;
  /** Onde o calendário abre, sem data: o mês seguinte ao da nota. */
  mesInicial?: string;
}

const ehCota = (l: LinhaDeImpostoNaTela) => Boolean(l.tributo && l.cota);
const iso = (d: Date | null) =>
  d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` : "";

function valorDe(texto: string): number {
  const n = Number.parseFloat(texto.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
  return Number.isNaN(n) ? 0 : n;
}
const moedaTexto = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const percentual = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;

/** O número da coluna "#": as cotas 2 e 3 não aparecem como linha. */
export function numeroDaLinhaDeImposto(linhas: LinhaDeImpostoNaTela[], i: number): string {
  const n = linhas.slice(0, i + 1).filter((l) => !ehCota(l) || l.cota === 1).length;
  return `I${String(n).padStart(2, "0")}`;
}

/** A linha é a 2ª ou a 3ª cota: ela aparece dentro da 1ª. */
export const linhaDentroDaCota = (l: LinhaDeImpostoNaTela) => ehCota(l) && l.cota !== 1;

/** O tributo, à esquerda da data. */
export function RotuloDoTributo({ linha, cotas }: { linha: LinhaDeImpostoNaTela; cotas?: boolean }) {
  if (!linha.tributo) return null;
  return (
    <div className="w-[104px] shrink-0 pt-1.5">
      <p className="text-[13px] font-semibold leading-tight">{ROTULO_DO_TRIBUTO[linha.tributo]}</p>
      {cotas && <p className="text-[10.5px] font-medium text-muted-foreground">3 cotas</p>}
      {linha.tributo === "IRPJ" && <p className="text-[10.5px] text-muted-foreground">IR + Ad. IR</p>}
    </div>
  );
}

/** A regra do vencimento, embaixo da data. */
export function RegraDoTributo({ linha }: { linha: LinhaDeImpostoNaTela }) {
  if (!linha.tributo || !linha.regra) return null;
  const mexida = Boolean(linha.dataDaRegra) && linha.data !== linha.dataDaRegra;
  const texto = mexida
    ? !linha.data
      ? linha.regra
      : linha.regraDaData && linha.regraDaData !== "data à mão"
        ? linha.regraDaData
        : "Data escolhida à mão"
    : !linha.dataDaRegra && linha.tributo !== "IR_INT" && linha.tributo !== "IOF"
      ? "Selecione o mês ou a data"
      : linha.motivo && linha.motivo !== "último dia útil do mês"
        ? linha.motivo
        : linha.regra;
  return <span className="mt-1 block text-[10.5px] font-medium text-muted-foreground">{texto}</span>;
}

function mesesDaLista(atual: string | null, hojeIso: string): string[] {
  const out: string[] = [];
  const [y, m] = hojeIso.slice(0, 7).split("-").map(Number);
  let c = m > 6 ? `${y}-${String(m - 6).padStart(2, "0")}` : `${y - 1}-${String(m + 6).padStart(2, "0")}`;
  for (let i = 0; i < 31; i++) {
    out.push(`${c}-01`);
    c = proximoMes(c);
  }
  return atual && !out.includes(atual) ? [atual, ...out] : out;
}

/** O mês de faturamento da nota: "Selecione o mês" enquanto não há. */
export function SeletorDoMes({
  mes,
  travado,
  hojeIso,
  rotulo,
  onMes,
  className,
}: {
  mes: string | null;
  travado: boolean;
  hojeIso: string;
  rotulo: string;
  onMes: (mes: string) => void;
  className?: string;
}) {
  if (travado) return <strong className="text-foreground">{mes ? mesCurtoDaNota(mes) : "—"}</strong>;
  return (
    <Select value={mes ?? undefined} onValueChange={onMes}>
      <SelectTrigger
        className={cn("h-8 w-[150px] bg-white text-[12.5px]", !mes && "border-amber-300 text-amber-800", className)}
        aria-label={rotulo}
      >
        <SelectValue placeholder="Selecione o mês" />
      </SelectTrigger>
      <SelectContent>
        {mesesDaLista(mes, hojeIso).map((m) => (
          <SelectItem key={m} value={m}>
            {mesCurtoDaNota(m)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

// ---------- A nota recolhida (17/12/2026) ----------
// Cada parcela de recebimento é uma nota, com a sua cadeia de impostos. A
// faixa da nota é um cabeçalho que recolhe as linhas dela; fechada, resume
// os vencimentos numa linha. Escolhida pelo Tiago entre três formas (tabela,
// cartões e esta) no protótipo de 16/12/2026.

export interface NotaDoImposto {
  nota: number;
  /** "R01", "Jan"… — o rótulo da parcela de recebimento. */
  origem: string;
  valor: number;
  mes: string | null;
}

export type SituacaoDaNota = "sem_mes" | "sem_data" | "pronta";

const aMao = (t: TributoDaPrevisao | null | undefined) => t === "IR_INT" || t === "IOF";

/** "2027-02-05" → "05/02/27". */
const dataCurta = (d: string) => (d.length === 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(2, 4)}` : "");

export function situacaoDaNota(linhas: LinhaDeImpostoNaTela[], mes: string | null): SituacaoDaNota {
  const semData = linhas.filter((l) => l.data.length !== 10);
  if (!mes && semData.some((l) => l.tributo && !aMao(l.tributo))) return "sem_mes";
  return semData.length > 0 ? "sem_data" : "pronta";
}

export function rotuloDaNota(n: NotaDoImposto, varias: boolean): string {
  return varias || n.origem !== "R01" ? `Nota da parcela ${n.origem}` : "Nota do job";
}

function SeloDaSituacao({ situacao, curto }: { situacao: SituacaoDaNota; curto?: boolean }) {
  const pronta = situacao === "pronta";
  const texto = pronta ? "Pronta" : situacao === "sem_mes" ? "Falta o mês" : "Falta data";
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-[2px] text-[10.5px] font-semibold",
        pronta ? "border-emerald-200 bg-white text-emerald-700" : "border-amber-200 bg-amber-50 text-amber-800",
      )}
      title={texto}
    >
      {pronta ? <Check className="h-2.5 w-2.5" /> : <AlertTriangle className="h-2.5 w-2.5" />}
      {curto ? null : texto}
    </span>
  );
}

/** "ISS 05/02 · PIS/COFINS 25/02 · IRPJ/CSLL 30/04, 31/05, 30/06". */
function resumoDosVencimentos(linhas: LinhaDeImpostoNaTela[]): string {
  const porTributo = new Map<string, string[]>();
  for (const l of linhas) {
    if (!l.tributo || l.data.length !== 10) continue;
    const lista = porTributo.get(l.tributo) ?? [];
    lista.push(dataCurta(l.data).slice(0, 5));
    porTributo.set(l.tributo, lista);
  }
  const juntos = new Map<string, string[]>();
  for (const [t, datas] of porTributo) {
    const chave = datas.join(", ");
    juntos.set(chave, [...(juntos.get(chave) ?? []), ROTULO_DO_TRIBUTO[t as TributoDaPrevisao]]);
  }
  return [...juntos].map(([datas, nomes]) => `${nomes.join("/")} ${datas}`).join(" · ");
}

const somaDe = (linhas: LinhaDeImpostoNaTela[]) =>
  Math.round(linhas.reduce((s, l) => s + valorDe(l.valorTexto), 0) * 100) / 100;

/**
 * O cabeçalho de uma nota: rótulo, valor, imposto com o % da nota, a
 * situação e o mês. Na sanfona ele recolhe as linhas; fechado, resume os
 * vencimentos numa linha.
 */
export function CabecalhoDaNota({
  nota,
  linhas,
  varias,
  travado,
  hojeIso,
  aberta,
  onAlternar,
  onMes,
}: {
  nota: NotaDoImposto;
  linhas: LinhaDeImpostoNaTela[];
  varias: boolean;
  travado: boolean;
  hojeIso: string;
  /** Sem `onAlternar`, o cabeçalho não recolhe (cartões). */
  aberta?: boolean;
  onAlternar?: () => void;
  onMes: (mes: string) => void;
}) {
  const imposto = somaDe(linhas);
  const situacao = situacaoDaNota(linhas, nota.mes);
  const resumo = resumoDosVencimentos(linhas);
  return (
    <tr>
      <td colSpan={5} className="border-b border-b-[#f4f2f2] bg-violet-50/30 px-4 py-2">
        <div className="flex items-center gap-x-3 text-[12px]">
          {onAlternar ? (
            <button
              type="button"
              onClick={onAlternar}
              aria-expanded={aberta}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md py-0.5 pr-1 font-semibold text-foreground hover:text-violet-800"
            >
              {aberta ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
              {rotuloDaNota(nota, varias)}
            </button>
          ) : (
            <span className="shrink-0 whitespace-nowrap font-semibold text-foreground">{rotuloDaNota(nota, varias)}</span>
          )}
          <span className="shrink-0 font-mono text-muted-foreground">{formatCurrency(nota.valor)}</span>
          <span className="text-muted-foreground">·</span>
          <span className="shrink-0 whitespace-nowrap text-muted-foreground">
            imposto <strong className="font-mono text-foreground">{formatCurrency(imposto)}</strong>
            {nota.valor > 0 && !(onAlternar && !aberta) && (
              <span className="font-mono"> ({percentual((imposto / nota.valor) * 100)})</span>
            )}
          </span>
          <SeloDaSituacao situacao={situacao} curto={Boolean(onAlternar && !aberta)} />
          <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground" title={resumo}>
            {onAlternar && !aberta ? resumo : null}
          </span>
          <span className="inline-flex shrink-0 items-center gap-2 text-muted-foreground">
            Faturada em
            <SeletorDoMes
              mes={nota.mes}
              travado={travado}
              hojeIso={hojeIso}
              rotulo={`Mês de faturamento da nota ${nota.origem}`}
              onMes={onMes}
            />
          </span>
        </div>
      </td>
    </tr>
  );
}

function CampoDoTotal({ valor, rotulo, onCommit }: { valor: number; rotulo: string; onCommit: (n: number) => void }) {
  const [texto, setTexto] = React.useState(moedaTexto(valor));
  React.useEffect(() => setTexto(moedaTexto(valor)), [valor]);
  return (
    <div className="ml-auto flex h-9 w-[180px] items-center gap-1.5 rounded-lg border border-border px-3">
      <span className="text-xs font-semibold text-muted-foreground">R$</span>
      <input
        aria-label={rotulo}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={() => {
          const n = valorDe(texto);
          if (Math.round(n * 100) !== Math.round(valor * 100)) onCommit(n);
          else setTexto(moedaTexto(valor));
        }}
        inputMode="decimal"
        className="w-full min-w-0 border-0 bg-transparent text-right font-mono text-[13px] font-semibold outline-none"
      />
    </div>
  );
}

/**
 * A linha do IRPJ ou da CSLL de uma nota: as 3 cotas lado a lado, cada uma
 * com a sua data e o valor embaixo; o valor da linha é o total, repartido
 * em 3 quando muda.
 */
export function LinhaDasCotas({
  linhas,
  i,
  travado,
  base,
  dias,
  onValores,
  onData,
  onRemover,
}: {
  linhas: LinhaDeImpostoNaTela[];
  i: number;
  travado: boolean;
  /** A base do percentual: o valor da nota (cada nota soma a alíquota). */
  base: number;
  dias?: DiasDoTributo;
  onValores: (valores: Record<string, string>) => void;
  onData: (id: string, data: string) => void;
  onRemover: (ids: string[]) => void;
}) {
  const primeira = linhas[i];
  const grupo = linhas.filter((l) => l.tributo === primeira.tributo && l.nota === primeira.nota && ehCota(l));
  const valores = grupo.map((g) => valorDe(g.valorTexto));
  const total = Math.round(valores.reduce((s, v) => s + v, 0) * 100) / 100;
  const pct = base > 0 ? (total / base) * 100 : 0;
  const mexida = grupo.some((g) => g.dataDaRegra && g.data !== g.dataDaRegra);
  const semMes = grupo.every((g) => !g.dataDaRegra);
  const regra = (primeira.regra ?? "").replace(" · último dia útil", "");
  const nome = primeira.tributo ? ROTULO_DO_TRIBUTO[primeira.tributo] : "";
  return (
    <tr className="border-b border-b-[#f4f2f2]">
      <td className="px-4 py-2.5 font-mono text-xs text-muted-foreground">{numeroDaLinhaDeImposto(linhas, i)}</td>
      <td className="px-4 py-2.5">
        <div className="flex items-start gap-3">
          <RotuloDoTributo linha={primeira} cotas />
          <div>
            <div className="flex flex-wrap items-start gap-2">
              {grupo.map((g, k) => (
                <div key={g.id} className="w-[138px]">
                  {travado ? (
                    <p className="pt-1.5 font-mono text-[13px]">{dataBr(g.data)}</p>
                  ) : (
                    <DatePicker
                      name={`imposto-data-${g.id}`}
                      value={g.data}
                      placeholder="Selecione"
                      className="h-9 text-[12.5px]"
                      dateDisabled={dias?.desabilitado}
                      legenda={dias?.legenda ? <LegendaDoCalendario texto={dias.legenda} /> : undefined}
                      mesInicial={dias?.mesInicial}
                      onDateChange={(d) => onData(g.id, iso(d))}
                    />
                  )}
                  <span className="mt-1 block text-[10.5px] font-medium text-muted-foreground">
                    {`${k + 1}ª · ${formatCurrency(valores[k])}`}
                  </span>
                </div>
              ))}
            </div>
            <span className="mt-0.5 block text-[10.5px] font-medium text-muted-foreground">
              {mexida
                ? "Datas escolhidas à mão"
                : semMes
                  ? "Selecione o mês de faturamento da nota"
                  : `${regra} · último dia útil de cada mês`}
            </span>
          </div>
        </div>
      </td>
      <td className="px-4 py-2.5">
        {travado ? (
          <p className="text-right font-mono text-[13px] font-semibold">{formatCurrency(total)}</p>
        ) : (
          <CampoDoTotal
            valor={total}
            rotulo={`Valor do ${nome}`}
            onCommit={(n) => {
              const partes = grupo.length === 3 ? emTresCotas(n) : grupo.map(() => n / grupo.length);
              onValores(Object.fromEntries(grupo.map((g, k) => [g.id, moedaTexto(partes[k])])));
            }}
          />
        )}
      </td>
      <td className="px-4 py-2.5 text-right font-mono text-[12.5px] text-muted-foreground">
        {base > 0 ? percentual(pct) : "—"}
      </td>
      <td className="px-4 py-2.5">
        {travado ? null : (
          <button
            type="button"
            onClick={() => onRemover(grupo.map((g) => g.id))}
            aria-label={`Remover o ${nome}`}
            title={`Remover o ${nome} (as 3 cotas)`}
            className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-lg border border-border bg-white text-california-red transition-colors hover:bg-california-red/5"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </td>
    </tr>
  );
}

/** A legenda embaixo do calendário: os dias que o tributo aceita. */
export function LegendaDoCalendario({ texto }: { texto: string }) {
  return <p className="max-w-[252px] px-3 pb-3 text-[11px] leading-snug text-muted-foreground">{texto}</p>;
}
