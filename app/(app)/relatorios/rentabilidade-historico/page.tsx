import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * A Rentabilidade dos jobs do histórico virou parte da Rentabilidade
 * (08/12/2026): uma tela só, com os jobs do sistema e os do histórico juntos,
 * cada job uma vez. O endereço antigo leva para ela, com o ano e a visão.
 */
export default async function RentabilidadeDoHistoricoPage({ searchParams }: Props) {
  const params = await searchParams;
  const p = new URLSearchParams();
  if (typeof params.ano === "string") p.set("ano", params.ano);
  if (params.visao === "marca" || params.visao === "job") p.set("visao", params.visao);
  redirect(`/relatorios/rentabilidade${p.size ? `?${p.toString()}` : ""}`);
}
