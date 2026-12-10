/**
 * As linhas do banco de um ou mais dias da Conciliação automática (um dia
 * por vez, 10/12/2026, a lentidão da aba): a página traz as pendentes, o dia
 * aberto e o resumo dos outros dias, e a barra de dias pede aqui cada dia
 * quando a pessoa chega nele (e o vizinho, adiantado). `todos=1` traz todos
 * os dias em aberto, para o "Todos os dias".
 *
 * Só leitura, com a sessão de quem pede (o RLS do extrato): GET, para os
 * pedidos correrem lado a lado e não entrarem na fila das Server Actions da
 * aba (conciliar, desfazer), que rodam uma de cada vez.
 */

import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { carregarLinhasDosDias } from "@/app/(app)/financeiro/conciliacao/banco-dados";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
/** O dia aberto e os vizinhos: mais do que isso, é o "Todos os dias". */
const DIAS_NO_MAXIMO = 7;

export async function GET(req: NextRequest) {
  const session = await requireSession();
  if (session.activeRole !== "administrador" && session.activeRole !== "financeiro") {
    return NextResponse.json({ error: "Sem permissão para a conciliação." }, { status: 403 });
  }
  const q = req.nextUrl.searchParams;
  const contaId = q.get("conta") ?? "";
  const todos = q.get("todos") === "1";
  const dias = (q.get("dias") ?? "").split(",").filter(Boolean);
  if (!UUID.test(contaId) || (!todos && (!dias.length || dias.length > DIAS_NO_MAXIMO || !dias.every((d) => DIA.test(d))))) {
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  }
  const dados = await carregarLinhasDosDias(createClient(), {
    tenantId: session.activeTenant.id,
    contaId,
    dias: todos ? "todos" : dias,
  });
  return NextResponse.json(dados, { headers: { "Cache-Control": "no-store" } });
}
