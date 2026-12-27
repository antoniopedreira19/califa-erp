"use client";

/**
 * O CNPJ da nota, escolhido entre os do cliente (decisão 362). Serve às três
 * telas em que ele se define: o envio do job, o envio em lote e o Faturar.
 *
 * Cliente de um CNPJ só segue com o campo de digitar, que vem em `children`.
 * Nada muda sozinho: a nota nasce com o mesmo CNPJ de antes.
 */

import * as React from "react";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import { cnpjDigitado, cnpjsParaANota, rotuloDoCnpj, type CnpjDoCliente } from "@/lib/clientes/cnpjs";
import { cn, formatCnpj } from "@/lib/utils";

export function CnpjDaNota({
  id,
  cnpjs,
  valor,
  onChange,
  rotulo,
  erro = false,
  children,
}: {
  id?: string;
  /** Todos os do cliente, inclusive os inativos. */
  cnpjs: CnpjDoCliente[];
  /** Só os números. */
  valor: string;
  onChange: (cnpj: string) => void;
  /** Para o leitor de tela. */
  rotulo: string;
  erro?: boolean;
  children: React.ReactNode;
}) {
  // O inativo só aparece na nota que já nasceu com ele.
  const [inicial] = React.useState(valor);
  const doCliente = cnpjsParaANota(cnpjs, inicial);
  if (doCliente.length === 0) return <>{children}</>;

  const atual = doCliente.find((c) => c.cnpj === valor) ?? null;
  const item = (cnpj: string, label: string) => ({
    value: cnpj,
    label,
    descricao: formatCnpj(cnpj),
    busca: cnpj,
    curto: formatCnpj(cnpj),
  });
  const itens = doCliente.map((c) => item(c.cnpj, rotuloDoCnpj(c)));
  if (valor && !atual) itens.unshift(item(valor, "Fora do cadastro do cliente"));

  return (
    <div className="space-y-1">
      <Combobox
        id={id}
        ariaLabel={rotulo}
        items={itens}
        value={valor || null}
        onChange={(v) => v && onChange(v)}
        placeholder="Selecione o CNPJ"
        buscaPlaceholder="Nome, ou outro CNPJ"
        larguraLista="w-[340px]"
        className={cn(
          COMBOBOX_COMO_SELECT,
          "font-mono text-[13px]",
          erro && "border-california-red ring-2 ring-california-red/15",
        )}
        acaoSemResultado={{
          rotulo: (b) => {
            const c = cnpjDigitado(b);
            return c ? `Usar ${formatCnpj(c)} só nesta nota` : "Outro CNPJ: digite os 14 números";
          },
          onClick: (b) => {
            const c = cnpjDigitado(b);
            if (c) onChange(c);
          },
        }}
      />
      {(atual || valor) && (
        <p className="truncate text-[11.5px] text-muted-foreground">
          {atual ? rotuloDoCnpj(atual) : "Fora do cadastro do cliente, só nesta nota."}
        </p>
      )}
    </div>
  );
}
