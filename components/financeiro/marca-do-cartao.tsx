/**
 * A miniatura do cartão: a cor do banco e a bandeira, para reconhecer de
 * relance. O banco é texto livre no cadastro: o que a tabela não conhece
 * fica em grafite, com o nome escrito ao lado do mesmo jeito.
 */

import { cn } from "@/lib/utils";

const BANCOS: Array<{ nome: RegExp; fundo: string; texto: string; sigla: string }> = [
  { nome: /santander/i, fundo: "#EC0000", texto: "#FFFFFF", sigla: "Santander" },
  { nome: /banco do brasil|^bb\b/i, fundo: "#FAE128", texto: "#003882", sigla: "BB" },
  { nome: /ita[uú]/i, fundo: "#EC7000", texto: "#FFFFFF", sigla: "Itaú" },
  { nome: /bradesco/i, fundo: "#CC092F", texto: "#FFFFFF", sigla: "Bradesco" },
  { nome: /nubank|^nu\b/i, fundo: "#820AD1", texto: "#FFFFFF", sigla: "Nu" },
  { nome: /caixa/i, fundo: "#005CA9", texto: "#FFFFFF", sigla: "Caixa" },
  { nome: /inter/i, fundo: "#FF7A00", texto: "#FFFFFF", sigla: "Inter" },
  { nome: /c6/i, fundo: "#242424", texto: "#FFFFFF", sigla: "C6" },
];
const OUTRO = { fundo: "#64748B", texto: "#FFFFFF", sigla: "" };

export function coresDoBanco(banco: string | null): { fundo: string; texto: string; sigla: string } {
  return (banco && BANCOS.find((b) => b.nome.test(banco))) || OUTRO;
}

const ROTULO: Record<string, string> = {
  visa: "Visa", master: "Mastercard", mastercard: "Mastercard", elo: "Elo", amex: "Amex", hipercard: "Hipercard", outra: "",
};
export function nomeDaBandeira(bandeira: string | null): string {
  return bandeira ? ROTULO[bandeira.toLowerCase()] ?? bandeira : "";
}

/** A bandeira desenhada: um selo claro, legível sobre qualquer cor de banco. */
export function Bandeira({ bandeira, className }: { bandeira: string | null; className?: string }) {
  const b = bandeira?.toLowerCase() ?? "";
  const nome = nomeDaBandeira(bandeira);
  if (!nome) return null;
  return (
    <span
      role="img"
      aria-label={nome}
      className={cn("inline-flex h-[15px] items-center justify-center rounded-[3px] bg-white px-1 ring-1 ring-black/10", className)}
    >
      {b.startsWith("master") ? (
        <svg viewBox="0 0 24 15" className="h-[11px] w-[18px]" aria-hidden>
          <circle cx="9" cy="7.5" r="6.5" fill="#EB001B" />
          <circle cx="15" cy="7.5" r="6.5" fill="#F79E1B" fillOpacity="0.9" />
        </svg>
      ) : b === "visa" ? (
        <span className="text-[9px] font-black italic leading-none tracking-tight text-[#1A1F71]">VISA</span>
      ) : b === "elo" ? (
        <span className="text-[9.5px] font-black leading-none tracking-tight text-black">elo</span>
      ) : (
        <span className="text-[8px] font-bold leading-none text-slate-700">{nome}</span>
      )}
    </span>
  );
}

export function MarcaDoCartao({
  banco,
  bandeira,
  apagado = false,
  className,
}: {
  banco: string | null;
  bandeira: string | null;
  /** Cartão encerrado: sem cor. */
  apagado?: boolean;
  className?: string;
}) {
  const c = apagado ? OUTRO : coresDoBanco(banco);
  const sigla = coresDoBanco(banco).sigla;
  return (
    <span
      className={cn("relative inline-flex h-[42px] w-[66px] shrink-0 overflow-hidden rounded-[7px] shadow-sm ring-1 ring-black/10", apagado && "opacity-60", className)}
      style={{ backgroundColor: c.fundo, color: c.texto }}
      title={[banco, nomeDaBandeira(bandeira)].filter(Boolean).join(" · ") || "Banco não informado"}
    >
      <span className="absolute left-1.5 top-1.5 text-[9px] font-bold leading-none">{sigla}</span>
      <Bandeira bandeira={bandeira} className="absolute bottom-1 right-1" />
    </span>
  );
}
