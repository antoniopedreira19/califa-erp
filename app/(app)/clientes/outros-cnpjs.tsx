"use client";

/**
 * Os outros CNPJs do cliente (decisão 362): filiais e subsidiárias que podem
 * receber nota. Ficam embaixo do campo CNPJ, como os outros e-mails e
 * telefones do mesmo formulário.
 *
 * Um botão por linha, e só o que cabe à situação dela: sem nota, excluir; com
 * nota, inativar (o número não muda mais). Quem garante é o banco.
 */

import * as React from "react";
import { Archive, Plus, RotateCcw, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MaskedInput } from "@/components/ui/masked-input";
import { oQueTemODono, type DonoDoCnpj } from "@/lib/clientes/cnpjs";
import type { OutroCnpj } from "@/lib/data/cnpjs-do-cliente";
import { cn, formatCnpj, isValidCnpj } from "@/lib/utils";
import { conferirOutroCnpj } from "./actions";

interface LinhaCnpj {
  uid: string;
  id: string | null;
  cnpj: string;
  /** O CNPJ como está gravado (linha nova: vazio). */
  gravado: string;
  nome: string;
  ativo: boolean;
  temNota: boolean;
  /** Gravado e sem nota: sai do cadastro ao salvar. */
  excluir: boolean;
  /** O outro cliente que já tem este CNPJ. */
  dono: { dono: DonoDoCnpj; podeTrazer: boolean } | null;
  /** O que se decidiu quando o CNPJ já é de outro cliente. */
  decisao: "trazer" | "dois" | null;
  conferindo: boolean;
}

let seq = 0;
const novoUid = () => `cnpj-${++seq}`;

const linhaVazia = (): LinhaCnpj => ({
  uid: novoUid(),
  id: null,
  cnpj: "",
  gravado: "",
  nome: "",
  ativo: true,
  temNota: false,
  excluir: false,
  dono: null,
  decisao: null,
  conferindo: false,
});

const doBanco = (outros: OutroCnpj[]): LinhaCnpj[] =>
  outros.map((o) => ({
    ...linhaVazia(),
    id: o.id,
    cnpj: o.cnpj,
    gravado: o.cnpj,
    nome: o.nome,
    ativo: o.ativo,
    temNota: o.tem_nota,
  }));

const vazia = (l: LinhaCnpj) => !l.id && !l.cnpj && !l.nome.trim();
const mexido = (l: LinhaCnpj) => l.cnpj.length === 14 && l.cnpj !== l.gravado;

export function useOutrosCnpjs(iniciais: OutroCnpj[], clienteId: string | undefined, principal: string) {
  const [linhas, setLinhas] = React.useState<LinhaCnpj[]>(() => doBanco(iniciais));

  const mudar = (uid: string, m: Partial<LinhaCnpj>) =>
    setLinhas((a) => a.map((l) => (l.uid === uid ? { ...l, ...m } : l)));

  /** O número mudou. Completo, pergunta ao servidor se é de outro cliente. */
  function digitar(uid: string, cnpj: string) {
    const gravado = linhas.find((l) => l.uid === uid)?.gravado ?? "";
    const conferir = cnpj !== gravado && isValidCnpj(cnpj);
    mudar(uid, { cnpj, dono: null, decisao: null, conferindo: conferir });
    if (!conferir) return;
    conferirOutroCnpj(cnpj, clienteId)
      .catch(() => null)
      .then((dono) =>
        // A resposta só vale para o número que ainda está no campo.
        setLinhas((a) => a.map((l) => (l.uid === uid && l.cnpj === cnpj ? { ...l, dono, conferindo: false } : l))),
      );
  }

  /** Repetido neste cliente. Avisa na linha digitada, e não na gravada; a
   *  gravada só acusa quando o principal passa a ser igual a ela. */
  function repetido(l: LinhaCnpj): "sim" | "inativo" | null {
    if (l.excluir || !l.ativo || l.cnpj.length !== 14) return null;
    if (l.cnpj === principal) return "sim";
    if (!mexido(l)) return null;
    const outra = linhas.find(
      (x) =>
        x.uid !== l.uid &&
        !x.excluir &&
        x.cnpj === l.cnpj &&
        (!mexido(x) || linhas.indexOf(x) < linhas.indexOf(l)),
    );
    return outra ? (outra.ativo ? "sim" : "inativo") : null;
  }

  let erro: string | null = null;
  for (const l of linhas) {
    if (vazia(l) || !l.ativo || l.excluir) continue;
    if (l.cnpj.length !== 14) erro = "Complete os 14 números do outro CNPJ.";
    else if (!isValidCnpj(l.cnpj)) erro = "Um dos outros CNPJs é inválido.";
    else if (repetido(l)) erro = "Há um CNPJ repetido neste cliente.";
    else if (l.conferindo) erro = "Conferindo o CNPJ…";
    else if (l.dono && !l.decisao) erro = "Um dos CNPJs já tem cadastro: escolha o que fazer com ele.";
    else if (!l.nome.trim()) erro = "Falta o nome de um dos CNPJs.";
    if (erro) break;
  }

  /** O que vai no formulário. */
  const json = () =>
    JSON.stringify(
      linhas
        .filter((l) => !vazia(l))
        .map((l) => ({
          id: l.id,
          cnpj: l.excluir || !l.ativo ? l.gravado || l.cnpj : l.cnpj,
          nome: l.nome,
          ativo: l.ativo,
          excluir: l.excluir,
          trazer_de: l.decisao === "trazer" ? (l.dono?.dono.id ?? null) : null,
        })),
    );

  /** Os cadastros que ficam inativos ao salvar. */
  const trazidos = linhas.flatMap((l) => (l.decisao === "trazer" && !l.excluir && l.dono ? [l.dono.dono.nome] : []));

  return {
    linhas,
    setLinhas,
    mudar,
    digitar,
    repetido,
    erro,
    json,
    trazidos,
    /** Depois de salvar, a lista volta a ser a do cadastro, com os ids. */
    recarregar: (outros: OutroCnpj[]) => setLinhas(doBanco(outros)),
  };
}

const BOTAO_LINHA =
  "inline-flex h-[34px] w-[34px] flex-none items-center justify-center rounded-lg border border-border bg-white text-muted-foreground transition-colors hover:border-california-red/45 hover:text-california-red";

/** O nome embaixo da Razão social, o número embaixo do CNPJ, e o botão. */
export function OutrosCnpjs({ estado }: { estado: ReturnType<typeof useOutrosCnpjs> }) {
  const { linhas, setLinhas, mudar, digitar, repetido } = estado;
  return (
    <div id="cnpjs" className="col-span-12 -mt-2.5 flex flex-col gap-1.5">
      {linhas.map((l) => {
        const rep = repetido(l);
        const parado = !l.ativo || l.excluir;
        const invalido = !parado && l.cnpj.length === 14 && !isValidCnpj(l.cnpj);
        const dono = !rep && !parado ? l.dono : null;
        return (
          <div key={l.uid} className="flex flex-col gap-1.5">
            <div className="grid grid-cols-12 gap-x-4 gap-y-1.5">
              <div className="relative col-span-12 sm:col-span-7">
                <Input
                  value={l.nome}
                  aria-label="Nome do CNPJ"
                  disabled={parado}
                  onChange={(e) => mudar(l.uid, { nome: e.target.value })}
                  placeholder="Filial ou subsidiária"
                  maxLength={120}
                  className={cn(parado && "bg-muted/40 pr-16 text-muted-foreground", l.excluir && "line-through")}
                />
                {!l.ativo && !l.excluir && (
                  <span className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-[11px] text-muted-foreground">
                    Inativo
                  </span>
                )}
              </div>
              <div className="col-span-12 flex items-center gap-2 sm:col-span-5">
                {l.id && (l.temNota || parado) ? (
                  <span
                    title={l.temNota ? "Já saiu nota para este CNPJ: o número não muda mais." : undefined}
                    className={cn(
                      "flex h-11 min-w-0 flex-1 items-center rounded-lg border border-border bg-muted/40 px-3.5 text-sm tabular-nums",
                      parado && "text-muted-foreground",
                      l.excluir && "line-through",
                    )}
                  >
                    {formatCnpj(l.gravado)}
                  </span>
                ) : (
                  <MaskedInput
                    mask="cnpj"
                    aria-label="Outro CNPJ"
                    defaultValue={l.cnpj}
                    onDigitsChange={(d) => digitar(l.uid, d)}
                    className={cn(
                      "min-w-0 flex-1 tabular-nums",
                      dono && !l.decisao && "border-[#f2cd8a] ring-2 ring-amber-500/[0.12]",
                      (rep || invalido) && "border-california-red ring-2 ring-california-red/[0.12]",
                    )}
                  />
                )}
                {parado ? (
                  <button
                    type="button"
                    className={BOTAO_LINHA}
                    aria-label={l.excluir ? "Desfazer a exclusão" : "Reativar CNPJ"}
                    title={l.excluir ? "Desfazer a exclusão" : "Reativar CNPJ"}
                    onClick={() => mudar(l.uid, { ativo: true, excluir: false })}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                ) : l.id && l.temNota ? (
                  <button
                    type="button"
                    className={BOTAO_LINHA}
                    aria-label={`Inativar ${l.nome}`}
                    title="Inativar: some das próximas notas. As que já saíram não mudam."
                    onClick={() => mudar(l.uid, { ativo: false })}
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <button
                    type="button"
                    className={BOTAO_LINHA}
                    aria-label={`Excluir ${l.nome || "CNPJ"}`}
                    title="Excluir"
                    onClick={() =>
                      l.id
                        ? mudar(l.uid, { excluir: true, cnpj: l.gravado, dono: null, decisao: null, conferindo: false })
                        : setLinhas((a) => a.filter((x) => x.uid !== l.uid))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
            {rep && (
              <p className="text-[11.5px] text-california-red">
                {rep === "inativo" ? "Já está neste cliente, inativo. Reative-o." : "Já está neste cliente."}
              </p>
            )}
            {invalido && <p className="text-[11.5px] text-california-red">CNPJ inválido.</p>}
            {dono && !l.decisao && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[#fde3b0] bg-[#fffbeb] px-[11px] py-[7px] text-[11.5px] text-[#92400e]">
                <span>
                  Já é do cliente <strong>{dono.dono.nome}</strong>, {oQueTemODono(dono.dono)}.
                </span>
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-[7px] border border-[#f2cd8a] bg-white px-[9px] py-[5px] text-[11.5px] font-semibold text-[#7c3d0a] transition-colors hover:bg-[#fef3c7]"
                  onClick={() =>
                    mudar(l.uid, {
                      decisao: dono.podeTrazer ? "trazer" : "dois",
                      nome: l.nome.trim() || dono.dono.nome.slice(0, 120),
                    })
                  }
                >
                  {dono.podeTrazer ? "Trazer para este cliente" : "Usar nos dois"}
                </button>
              </div>
            )}
            {dono && l.decisao && (
              <p className="text-[11.5px] text-muted-foreground">
                {l.decisao === "trazer" ? "Ao salvar, fica inativo o cadastro " : "Continua também em "}
                <strong className="text-foreground">{dono.dono.nome}</strong>.{" "}
                <button
                  type="button"
                  className="font-semibold text-california-red hover:underline"
                  onClick={() => mudar(l.uid, { decisao: null })}
                >
                  Desfazer
                </button>
              </p>
            )}
          </div>
        );
      })}
      <div className="grid grid-cols-12 gap-x-4">
        <div className="col-span-12 flex sm:col-span-5 sm:col-start-8">
          <button
            type="button"
            onClick={() => setLinhas((a) => [...a, linhaVazia()])}
            className="inline-flex items-center gap-1.5 self-start whitespace-nowrap border-0 bg-transparent p-0 text-[11.5px] font-semibold text-california-red transition-colors hover:underline"
          >
            <Plus className="h-3 w-3" />
            Adicionar CNPJ
          </button>
        </div>
      </div>
    </div>
  );
}
