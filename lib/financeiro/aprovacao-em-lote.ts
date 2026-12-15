/**
 * Aprovação e reversão de PPs em lote (decisão 313): a regra do que entra e
 * do que fica de fora, num lugar só. A tela de confirmação mostra o motivo, e
 * a Server Action confere de novo com o que está no banco.
 *
 * Fica de fora a PP que pede uma decisão só dela: escolher o cartão,
 * autorizar o pagamento fora do cadastro, completar ou conferir a nota,
 * repetir o ISS retido que outra PP já registrou.
 *
 * Testes: node --import tsx --test lib/financeiro/aprovacao-em-lote.test.ts
 */
import {
  faltaNasNotasParaAprovar,
  nfInicial,
  parteDaNota,
  type NotasFiscaisDaLinhaPP,
} from "@/lib/fiscal/nf-da-pp";

/** Quantas PPs vão por chamada: o lote grande não estoura o tempo do
 *  servidor, e a tela mostra o andamento. */
export const PPS_POR_ENVIO = 10;

/** O que a regra lê da PP; a linha da lista (`PPRow`) já tem tudo. */
export interface PPNoLote {
  codigo: string;
  valor: number;
  cartao_corporativo: boolean;
  pagamento_fora_do_cadastro: object | null;
  estabelecimento_id: string | null;
  notas_fiscais: NotasFiscaisDaLinhaPP | null;
}

/** Por que a PP não se aprova em lote; null = entra. */
export function motivoForaDoLote(pp: PPNoLote): string | null {
  if (pp.cartao_corporativo) return "Cartão corporativo: falta escolher o cartão e o centro de custo.";
  if (pp.pagamento_fora_do_cadastro) return "Pagamento fora do cadastro: precisa ser autorizado na PP.";
  if (!pp.notas_fiscais) return null;
  const { notas } = pp.notas_fiscais;
  if (notas.some((n) => n.leitura_divergente)) {
    return "A leitura da nota não bate com o que foi informado: confira na PP.";
  }
  if (notas.some((n) => n.registrada && n.registrada.na_pp !== pp.codigo && (n.registrada.iss_aliquota ?? 0) > 0)) {
    return "A nota já foi registrada em outra PP com ISS retido: aprove pela PP.";
  }
  if (faltaNasNotasParaAprovar(notas.map((n) => nfInicial(n, pp.estabelecimento_id)), pp.valor)) {
    return "Nota fiscal com dados faltando ou valor acima da PP: confira em “Dados da PP”.";
  }
  return null;
}

/**
 * As notas como `aprovarPPComNotaFiscal` recebe, com o que a produção
 * informou e sem retenção. O crédito fica no automático; a nota que outra PP
 * já registrou leva o crédito de lá. Null na PP sem nota.
 */
export function notasParaAprovarEmLote(pp: PPNoLote) {
  if (!pp.notas_fiscais) return null;
  return {
    notas: pp.notas_fiscais.notas.map((n) => {
      const nf = nfInicial(n, pp.estabelecimento_id);
      const deOutra = n.registrada && n.registrada.na_pp !== pp.codigo ? n.registrada : null;
      return {
        anexo_id: nf.anexo_id,
        numero: nf.numero.trim(),
        data_emissao: nf.emissao,
        valor: nf.valor,
        tomador_estabelecimento_id: nf.tomador,
        valor_na_pp: parteDaNota(nf),
        credito_retirado: deOutra?.credito_retirado ?? false,
        credito_motivo: deOutra?.credito_retirado ? deOutra.credito_motivo : null,
      };
    }),
    retencoes: [],
  };
}

/** A data de pagamento de cada PP: a única do lote ou o prazo dela, com a
 *  data nova nas que já venceram. Vazia = falta escolher. */
export function dataNoLote(
  prazo: string,
  hoje: string,
  escolha: { modo: "prazo" | "uma"; dataUnica: string; dataVencidas: string },
): string {
  if (escolha.modo === "uma") return escolha.dataUnica;
  const dia = prazo.slice(0, 10);
  return dia < hoje ? escolha.dataVencidas : dia;
}

/** Tem parcela paga: só se reverte depois de cancelar a baixa (decisão 253). */
export function temBaixa(pp: { parcelas: ReadonlyArray<{ pago_em: string | null }> }): boolean {
  return pp.parcelas.some((p) => p.pago_em !== null);
}
