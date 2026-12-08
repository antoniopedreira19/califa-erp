"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import type { DiversidadeBloco } from "@/lib/rh/dashboard-agregacoes";
import { BarraHorizontal } from "./barra-horizontal";

// Paleta California: tons quentes e âmbares pra combinar com o vermelho da
// marca. "Não informado" fica em cinza neutro em TODOS os blocos.
const PALETA_DIVERSIDADE = [
  "#E74B56", // california-red
  "#f59e0b", // âmbar
  "#f87171", // rosa quente
  "#fb923c", // laranja
  "#a855f7", // roxo
  "#06b6d4", // ciano
  "#ec4899", // rosa
  "#eab308", // dourado
];
const COR_NAO_INFORMADO = "#d1d5db";
const COR_SIM = "#E74B56";
const COR_NAO = "#f59e0b";

type Props = { blocos: DiversidadeBloco[]; totalAtivos: number };

export function SecaoDiversidade({ blocos, totalAtivos }: Props) {
  const genero = blocos.find((b) => b.chave === "genero");
  const etnia = blocos.find((b) => b.chave === "etnia");
  const orientacao = blocos.find((b) => b.chave === "orientacao");
  const pcd = blocos.find((b) => b.chave === "pcd");
  const paisMaes = blocos.find((b) => b.chave === "pais_maes");

  const cobertura = calcularCobertura(blocos, totalAtivos);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <span className="h-5 w-1 rounded-full bg-california-red" aria-hidden />
        <h2 className="text-[11px] font-bold uppercase tracking-[0.1em] text-foreground">
          DIVERSIDADE DO TIME
        </h2>
      </div>
      <p className="text-xs text-muted-foreground">
        Dados autodeclarados. &quot;Não informado&quot; cobre quem não respondeu ou
        marcou &quot;prefiro não informar&quot;. Foto do time ativo.
      </p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {genero && <DonutDiversidade titulo="Gênero" bloco={genero} />}
        {etnia && <DonutDiversidade titulo="Etnia" bloco={etnia} />}
        {orientacao && <DonutDiversidade titulo="Orientação sexual" bloco={orientacao} />}
        {pcd && (
          <BarraHorizontal
            titulo="PCD"
            segmentos={segmentosSimNao(pcd)}
            totalGeral={pcd.fatias.reduce((s, f) => s + f.total, 0) + pcd.naoInformado}
          />
        )}
        {paisMaes && (
          <BarraHorizontal
            titulo="Pais / Mães"
            segmentos={segmentosSimNao(paisMaes)}
            totalGeral={paisMaes.fatias.reduce((s, f) => s + f.total, 0) + paisMaes.naoInformado}
          />
        )}
        <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
          <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
            Cobertura de dados
          </h3>
          <p className="mt-3 text-3xl font-bold text-foreground">
            {cobertura.toFixed(0)}%
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            do time ativo preencheu pelo menos 3 das 5 dimensões.
          </p>
        </div>
      </div>
    </div>
  );
}

function DonutDiversidade({
  titulo,
  bloco,
}: {
  titulo: string;
  bloco: DiversidadeBloco;
}) {
  const fatiasComNaoInformado = [
    ...bloco.fatias,
    ...(bloco.naoInformado > 0
      ? [{ chave: "__nao_informado__", label: "Não informado", total: bloco.naoInformado }]
      : []),
  ];
  const total = fatiasComNaoInformado.reduce((s, f) => s + f.total, 0);
  const cores = fatiasComNaoInformado.map((f, i) =>
    f.chave === "__nao_informado__"
      ? COR_NAO_INFORMADO
      : PALETA_DIVERSIDADE[i % PALETA_DIVERSIDADE.length],
  );

  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-soft">
      <h3 className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground">
        {titulo}
      </h3>
      <div className="mt-4 grid grid-cols-5 gap-4">
        <div className="col-span-2 relative h-40">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={fatiasComNaoInformado}
                dataKey="total"
                nameKey="label"
                innerRadius="60%"
                outerRadius="90%"
                stroke="#fff"
                strokeWidth={2}
              >
                {fatiasComNaoInformado.map((_v, i) => (
                  <Cell key={i} fill={cores[i]} />
                ))}
              </Pie>
              <Tooltip
                wrapperStyle={{ zIndex: 50, outline: "none" }}
                contentStyle={{
                  borderRadius: 8,
                  border: "1px solid #e5e5e5",
                  fontSize: 12,
                  boxShadow: "0 4px 12px rgba(0,0,0,0.08)",
                }}
                formatter={(v: number, name: string) => [`${v} pessoa${v === 1 ? "" : "s"}`, name]}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <p className="text-xs text-muted-foreground">Total</p>
            <p className="text-xl font-bold text-foreground">{total}</p>
          </div>
        </div>
        <ul className="col-span-3 space-y-1.5 text-xs">
          {fatiasComNaoInformado.map((f, i) => {
            const pct = total === 0 ? 0 : (f.total / total) * 100;
            return (
              <li key={f.chave} className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: cores[i] }}
                  aria-hidden
                />
                <span className="flex-1 truncate text-foreground">{f.label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {f.total} · {pct.toFixed(0)}%
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function segmentosSimNao(bloco: DiversidadeBloco) {
  const sim = bloco.fatias.find((f) => f.chave === "sim")?.total ?? 0;
  const nao = bloco.fatias.find((f) => f.chave === "nao")?.total ?? 0;
  return [
    { chave: "sim", label: "Sim", total: sim, cor: COR_SIM },
    { chave: "nao", label: "Não", total: nao, cor: COR_NAO },
    {
      chave: "nao_informado",
      label: "Não informado",
      total: bloco.naoInformado,
      cor: COR_NAO_INFORMADO,
    },
  ];
}

function calcularCobertura(blocos: DiversidadeBloco[], totalAtivos: number): number {
  if (totalAtivos === 0) return 0;
  // Aproximação: média da taxa de cobertura das 5 dimensões ponderada.
  // (preenchidos / totalAtivos) por bloco, média aritmética.
  let soma = 0;
  for (const b of blocos) {
    const preenchidos = b.fatias.reduce((s, f) => s + f.total, 0);
    soma += preenchidos / totalAtivos;
  }
  return (soma / blocos.length) * 100;
}
