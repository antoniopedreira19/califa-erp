/**
 * Benchmark informal do motor de conciliação (04/12/2026).
 *
 * Gera um cenário com 500 movimentos × 400 títulos × 300 lançamentos, roda o
 * `casar` N vezes e reporta média. Para medir o efeito das pré-computações e
 * dos índices por chave antes/depois de uma refatoração.
 *
 * Uso: `tsx scripts/bench-motor-conciliacao.ts`
 */
import { casar, type LancamentoDoMotor, type MovimentoDoMotor, type TituloDoMotor } from "@/lib/conciliacao/motor";

function dia(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

const N_MOV = 500;
const N_TIT = 400;
const N_LAN = 300;
const BASE = "2026-11-01";

const titulos: TituloDoMotor[] = [];
for (let i = 0; i < N_TIT; i++) {
  const valor = 100 + (i % 97) * 37.13;
  titulos.push({
    id: `t${i}`,
    lado: i % 3 === 0 ? "receber" : "pagar",
    origem: i % 3 === 0 ? "nf" : i % 2 === 0 ? "pp" : "avulso",
    ref: `REF-${i}`,
    contraparte: `Fornecedor ${i % 50}`,
    cnpj: `${String(i % 999).padStart(14, "0")}`,
    vencimento: dia(BASE, i % 30),
    valor,
    liquido: valor,
    forma: i % 2 === 0 ? "pix" : "boleto",
    centro: null,
  });
}

const lancamentos: LancamentoDoMotor[] = [];
for (let i = 0; i < N_LAN; i++) {
  const valor = 50 + (i % 83) * 41.7;
  lancamentos.push({
    id: `l${i}`,
    data: dia(BASE, i % 30),
    valor: i % 3 === 0 ? valor : -valor,
    descricao: `Lançamento ${i}`,
  });
}

const movimentos: MovimentoDoMotor[] = [];
for (let i = 0; i < N_MOV; i++) {
  const valor = 80 + (i % 101) * 29.9;
  movimentos.push({
    ordem: i,
    data: dia(BASE, i % 30),
    valor: i % 4 === 0 ? valor : -valor,
    historico: `PIX ENVIADO ${String(i % 999).padStart(14, "0")} FORNECEDOR ${i % 50}`,
  });
}

const regras = Array.from({ length: 10 }, (_, i) => ({
  padrao: `TAR ${i}`,
  centro: "04 · Tarifa bancária",
  criadaEm: "2026-10-01",
  usos: 1,
}));

function run(n: number) {
  for (let i = 0; i < n; i++) {
    casar(movimentos, { titulos, lancamentos, lotes: [], regras });
  }
}

run(1); // aquecer

const RODADAS = 30;
const t0 = performance.now();
run(RODADAS);
const t1 = performance.now();

const media = (t1 - t0) / RODADAS;
console.log(`Cenário: ${N_MOV} movimentos × ${N_TIT} títulos × ${N_LAN} lançamentos`);
console.log(`Média por chamada de casar(): ${media.toFixed(2)} ms (${RODADAS} rodadas)`);
