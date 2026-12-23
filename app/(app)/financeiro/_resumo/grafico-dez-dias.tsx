"use client";

import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatarBRLAbreviado, formatarBRLCompleto } from "@/lib/rh/dashboard-formatos";
import type { DiaDoResumo } from "@/lib/financeiro/resumo";
import { COR, diaMes } from "./formato";
import { MASCARA, useValoresOcultos } from "@/components/valores-ocultos";

function Cartao({ active, payload, ocultos }: { active?: boolean; payload?: Array<{ payload: DiaDoResumo }>; ocultos?: boolean }) {
  const d = active ? payload?.[0]?.payload : undefined;
  if (!d) return null;
  const partes = [
    ["Saldo previsto", d.saldo, COR.saldo],
    ["A receber", d.entradas, COR.receber],
    ["A pagar", d.saidas, COR.pagar],
  ] as const;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-elevated">
      <p className="mb-1 font-semibold text-foreground">{diaMes(d.data)}</p>
      {partes.map(([nome, valor, cor]) => (
        <p key={nome} className="flex items-center gap-2 text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ background: cor }} />
          {nome}
          <span className="ml-auto pl-4 font-medium tabular-nums text-foreground">{ocultos ? MASCARA : formatarBRLCompleto(valor)}</span>
        </p>
      ))}
    </div>
  );
}

/** O saldo em cima, as entradas e as saídas embaixo: num eixo só, o saldo em
 *  milhões achataria o movimento do dia. Clicar num dia o escolhe. */
export default function GraficoDezDias({
  dias,
  dia,
  onDia,
}: {
  dias: DiaDoResumo[];
  dia: string;
  onDia: (data: string) => void;
}) {
  // Oculto, o gráfico guarda a forma e esconde os números (eixos e cartão).
  const ocultos = useValoresOcultos();
  const eixoEmReais = (v: number) => (ocultos ? "•••" : formatarBRLAbreviado(Math.abs(v)));
  const dados = dias.map((d) => ({ ...d, saida: -d.saidas }));
  const clicar = (e: { activeLabel?: string | number } | null) => {
    if (e?.activeLabel) onDia(String(e.activeLabel));
  };
  const eixo = { tick: { fill: "#606060", fontSize: 11 }, tickLine: false, axisLine: false, width: 72 } as const;
  return (
    <div className="flex cursor-pointer flex-col">
      <div className="h-[128px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={dados} syncId="resumo-financeiro" onClick={clicar} margin={{ top: 8, right: 20, bottom: 0, left: 0 }}>
            <CartesianGrid stroke="#ececec" vertical={false} />
            <XAxis dataKey="data" hide />
            <YAxis {...eixo} tickCount={4} domain={["auto", "auto"]} tickFormatter={eixoEmReais} />
            <Tooltip content={<Cartao ocultos={ocultos} />} wrapperStyle={{ zIndex: 50, outline: "none" }} cursor={{ stroke: "#c4c4c4" }} />
            <ReferenceLine x={dia} stroke="#c4c4c4" strokeDasharray="3 3" />
            {/* Barra invisível: põe o ponto no meio da coluna do dia, como embaixo. */}
            <Bar dataKey="saldo" fill="transparent" isAnimationActive={false} />
            <Line
              dataKey="saldo"
              type="linear"
              stroke={COR.saldo}
              strokeWidth={2}
              dot={{ r: 4, fill: COR.saldo, stroke: "#fff", strokeWidth: 2 }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="h-[112px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={dados} syncId="resumo-financeiro" stackOffset="sign" onClick={clicar} margin={{ top: 6, right: 20, bottom: 0, left: 0 }}>
            <XAxis dataKey="data" tickFormatter={diaMes} tick={{ fill: "#606060", fontSize: 11 }} tickLine={false} axisLine={false} />
            <YAxis {...eixo} tickCount={3} tickFormatter={eixoEmReais} />
            <Tooltip content={() => null} cursor={{ fill: "rgba(0,0,0,0.04)" }} />
            <ReferenceLine y={0} stroke="#c4c4c4" />
            <Bar dataKey="entradas" stackId="dia" maxBarSize={22} radius={[4, 4, 0, 0]} fill={COR.receber} isAnimationActive={false} />
            <Bar dataKey="saida" stackId="dia" maxBarSize={22} radius={[4, 4, 0, 0]} fill={COR.pagar} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
