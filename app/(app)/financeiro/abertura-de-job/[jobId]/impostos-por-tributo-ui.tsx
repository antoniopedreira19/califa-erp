"use client";

/**
 * As peças do cronograma de impostos por tributo (decisão 318), no bloco
 * "Impostos · cronograma de recolhimento" da abertura:
 *
 *   - a faixa de cada nota prevista, com o mês de faturamento;
 *   - o tributo ao lado da data e a regra do vencimento embaixo dela;
 *   - a linha do IRPJ e a da CSLL, com as 3 cotas lado a lado (o modo C do
 *     protótipo de 14/12/2026). O dado continua uma linha por cota: é a
 *     tela que junta.
 */
import * as React from "react";
import { Trash2 } from "lucide-react";
import { DatePicker } from "@/components/ui/date-picker";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency } from "@/lib/utils";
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
    ? "Data escolhida à mão"
    : !linha.dataDaRegra && linha.tributo !== "IR_INT" && linha.tributo !== "IOF"
      ? "Escolha o mês de faturamento da nota"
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

/** A faixa de cada nota, antes da primeira linha dela. */
export function FaixaDaNota({
  linhas,
  i,
  travado,
  mes,
  valorDaNota,
  hojeIso,
  onMes,
}: {
  linhas: LinhaDeImpostoNaTela[];
  i: number;
  travado: boolean;
  mes: string | null;
  valorDaNota: number | null;
  hojeIso: string;
  onMes: (mes: string) => void;
}) {
  const l = linhas[i];
  if (!l?.nota) return null;
  if (i > 0 && linhas[i - 1]?.nota === l.nota) return null;
  const varias = new Set(linhas.map((x) => x.nota).filter(Boolean)).size > 1;
  const imposto = linhas.filter((x) => x.nota === l.nota).reduce((s, x) => s + valorDe(x.valorTexto), 0);
  return (
    <tr>
      <td colSpan={5} className="border-b border-b-[#f4f2f2] bg-violet-50/30 px-4 py-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px]">
          <span className="font-semibold text-foreground">
            {varias || l.origem !== "R01" ? `Nota da parcela ${l.origem ?? l.nota}` : "Nota do job"}
          </span>
          {valorDaNota !== null && <span className="font-mono text-muted-foreground">{formatCurrency(valorDaNota)}</span>}
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground">
            imposto <strong className="font-mono text-foreground">{formatCurrency(imposto)}</strong>
          </span>
          <span className="ml-auto inline-flex items-center gap-2 text-muted-foreground">
            Faturada em
            {travado ? (
              <strong className="text-foreground">{mes ? mesCurtoDaNota(mes) : "—"}</strong>
            ) : (
              <Select value={mes ?? undefined} onValueChange={onMes}>
                <SelectTrigger
                  className="h-8 w-[132px] bg-white text-[12.5px]"
                  aria-label={`Mês de faturamento da nota ${l.origem ?? l.nota}`}
                >
                  <SelectValue placeholder="Escolha o mês" />
                </SelectTrigger>
                <SelectContent>
                  {mesesDaLista(mes, hojeIso).map((m) => (
                    <SelectItem key={m} value={m}>
                      {mesCurtoDaNota(m)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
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
  impostoPrevisto,
  onValores,
  onData,
  onRemover,
}: {
  linhas: LinhaDeImpostoNaTela[];
  i: number;
  travado: boolean;
  impostoPrevisto: number;
  onValores: (valores: Record<string, string>) => void;
  onData: (id: string, data: string) => void;
  onRemover: (ids: string[]) => void;
}) {
  const primeira = linhas[i];
  const grupo = linhas.filter((l) => l.tributo === primeira.tributo && l.nota === primeira.nota && ehCota(l));
  const valores = grupo.map((g) => valorDe(g.valorTexto));
  const total = Math.round(valores.reduce((s, v) => s + v, 0) * 100) / 100;
  const pct = impostoPrevisto > 0 ? (total / impostoPrevisto) * 100 : 0;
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
                      className="h-9 text-[12.5px]"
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
                  ? "Escolha o mês de faturamento da nota"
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
        {impostoPrevisto > 0 ? percentual(pct) : "—"}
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
