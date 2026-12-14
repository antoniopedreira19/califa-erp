"use client";

/** O cadastro de fornecedor só pelo CNPJ, de dentro da recorrência.
 *
 *  Decisão 312 (14/12/2026): o Custo Fixo da California tem quase todas as
 *  recorrências sem fornecedor (136 de 138), porque o cadastro completo pede
 *  e-mail, telefone e conta antes de salvar. Aqui quem lança a recorrência
 *  digita o CNPJ, a Receita preenche o resto e o fornecedor nasce
 *  selecionado. E-mail e telefone vêm da Receita quando ela tem; conta e
 *  PIX ficam para depois, pelo lápis.
 *
 *  O que continua protegendo os pagamentos, sem nada novo:
 *   * a remessa do banco recusa o título sem conta nem PIX no cadastro;
 *   * a PP recusa o fornecedor sem e-mail, telefone ou conta (decisão 255).
 *
 *  Só a recorrência abre este pop-up. As outras telas seguem no cadastro
 *  completo (`NovoFornecedorDialog`), e "Cadastro completo" daqui leva para
 *  ele com o CNPJ já digitado.
 */

import * as React from "react";
import { AlertTriangle, Building2, Check, FileText, Info } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MaskedInput } from "@/components/ui/masked-input";
import { cn, formatCep, formatCnpj, isValidCnpj, onlyDigits } from "@/lib/utils";
import { consultarCnpj, type RespostaDoCnpj } from "@/lib/consulta-cnpj";
import { hojeEmSaoPauloIso } from "@/lib/calculos/janelas-pagamento";
import {
  consultaDaRespostaDoCnpj,
  consultaParaGravar,
  formatarCnae,
  ROTULO_DO_REGIME,
  type ConsultaDoRegime,
} from "@/lib/fiscal/regime-do-fornecedor";
import {
  buscarFornecedorPorDocumento,
  criarFornecedorPeloCnpj,
  type FornecedorResumo,
} from "./actions";

type Etapa =
  | { tipo: "digitando" }
  | { tipo: "consultando" }
  | { tipo: "invalido" }
  | { tipo: "duplicado"; fornecedor: FornecedorResumo }
  | { tipo: "nao_encontrado" }
  | { tipo: "falhou" }
  | { tipo: "sem_regime" }
  | { tipo: "achou"; dados: RespostaDoCnpj; consulta: ConsultaDoRegime };

/** E-mail da Receita: só se parecer e-mail (ela manda "" ou lixo). */
function emailDaReceita(v: string | null | undefined): string {
  const e = (v ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : "";
}

/** Telefone da Receita: só com DDD e 10 ou 11 dígitos. */
function telefoneDaReceita(v: string | null | undefined): string {
  const t = onlyDigits(v ?? "");
  return t.length === 10 || t.length === 11 ? t : "";
}

/** "2019-01-01" → "01/2019". */
function mesAno(iso: string | null): string | null {
  return iso ? `${iso.slice(5, 7)}/${iso.slice(0, 4)}` : null;
}

function enderecoEmUmaLinha(d: RespostaDoCnpj): string {
  const rua = [d.logradouro, d.numero].filter(Boolean).join(", ");
  const partes = [
    [rua, d.complemento].filter(Boolean).join(" · "),
    d.bairro,
    [d.municipio, d.uf].filter(Boolean).join("/"),
    d.cep ? formatCep(onlyDigits(String(d.cep))) : "",
  ].filter(Boolean);
  return partes.join(" · ");
}

export function CadastroPeloCnpjDialog({
  open,
  onOpenChange,
  cnpjInicial,
  onCriado,
  onSelecionarExistente,
  onCadastroCompleto,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** CNPJ digitado na busca do campo ("Cadastrar «…»"). */
  cnpjInicial?: string;
  onCriado: (fornecedor: FornecedorResumo) => void;
  onSelecionarExistente: (fornecedor: FornecedorResumo) => void;
  /** Leva ao cadastro completo, com o CNPJ que estava digitado. */
  onCadastroCompleto: (cnpj: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100vh-64px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl">
        <DialogHeader className="flex-none flex-row items-start gap-4 space-y-0 border-b border-border pb-[18px] pl-6 pr-14 pt-6">
          <span className="mt-0.5 hidden flex-none text-california-red sm:block">
            <Building2 className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <DialogTitle>Novo fornecedor pelo CNPJ</DialogTitle>
            <DialogDescription className="mt-1 text-[12.5px] leading-snug">
              A Receita preenche o cadastro. Ao criar, ele já fica selecionado na recorrência.
            </DialogDescription>
          </div>
        </DialogHeader>
        {/* Remonta a cada abertura: começa do zero, ou do CNPJ da busca. */}
        {open && (
          <Corpo
            key={cnpjInicial ?? ""}
            cnpjInicial={cnpjInicial}
            onCancelar={() => onOpenChange(false)}
            onCriado={(f) => {
              onCriado(f);
              onOpenChange(false);
            }}
            onSelecionarExistente={(f) => {
              onSelecionarExistente(f);
              onOpenChange(false);
            }}
            onCadastroCompleto={onCadastroCompleto}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Corpo({
  cnpjInicial,
  onCancelar,
  onCriado,
  onSelecionarExistente,
  onCadastroCompleto,
}: {
  cnpjInicial?: string;
  onCancelar: () => void;
  onCriado: (fornecedor: FornecedorResumo) => void;
  onSelecionarExistente: (fornecedor: FornecedorResumo) => void;
  onCadastroCompleto: (cnpj: string) => void;
}) {
  const [cnpj, setCnpj] = React.useState(onlyDigits(cnpjInicial ?? "").slice(0, 14));
  const [etapa, setEtapa] = React.useState<Etapa>({ tipo: "digitando" });
  const [nome, setNome] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [telefone, setTelefone] = React.useState("");
  /** Remonta o telefone (MaskedInput não é controlado) quando a Receita o traz. */
  const [chaveTelefone, setChaveTelefone] = React.useState(0);
  const [daReceita, setDaReceita] = React.useState({ email: false, telefone: false });
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [cnaeDescricao, setCnaeDescricao] = React.useState<string | null>(null);
  /** A última consulta pedida: digitar de novo no meio descarta a anterior. */
  const pedido = React.useRef(0);

  const consultar = React.useCallback(async (digitos: string) => {
    const meu = ++pedido.current;
    setErro(null);
    if (!isValidCnpj(digitos)) {
      setEtapa({ tipo: "invalido" });
      return;
    }
    setEtapa({ tipo: "consultando" });
    const existente = await buscarFornecedorPorDocumento(digitos);
    if (meu !== pedido.current) return;
    if (existente.existe) {
      setEtapa({ tipo: "duplicado", fornecedor: existente.fornecedor });
      return;
    }
    const r = await consultarCnpj(digitos);
    if (meu !== pedido.current) return;
    if (r.status !== "ok") {
      setEtapa({ tipo: r.status });
      return;
    }
    const consulta = consultaDaRespostaDoCnpj(r.dados, digitos, hojeEmSaoPauloIso());
    if (!consulta) {
      setEtapa({ tipo: "sem_regime" });
      return;
    }
    const e = emailDaReceita(r.dados.email);
    const t = telefoneDaReceita(r.dados.ddd_telefone_1);
    setNome((r.dados.nome_fantasia || r.dados.razao_social || "").trim());
    setEmail(e);
    setTelefone(t);
    setChaveTelefone((n) => n + 1);
    setDaReceita({ email: Boolean(e), telefone: Boolean(t) });
    setEtapa({ tipo: "achou", dados: r.dados, consulta });
  }, []);

  // CNPJ que veio da busca do campo: consulta ao abrir.
  React.useEffect(() => {
    if (cnpj.length === 14) void consultar(cnpj);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A descrição do CNAE mora num arquivo grande: carrega sob demanda.
  const cnaePrincipal = etapa.tipo === "achou" ? etapa.consulta.cnaePrincipal ?? null : null;
  React.useEffect(() => {
    setCnaeDescricao(null);
    if (!cnaePrincipal) return;
    let vivo = true;
    import("@/lib/fiscal/cnaes").then(({ descricaoDoCnae }) => {
      if (vivo) setCnaeDescricao(descricaoDoCnae(cnaePrincipal));
    });
    return () => {
      vivo = false;
    };
  }, [cnaePrincipal]);

  function aoDigitar(digitos: string) {
    setCnpj(digitos);
    if (digitos.length === 14) void consultar(digitos);
    else {
      pedido.current++;
      setEtapa({ tipo: "digitando" });
    }
  }

  const emailInvalido = email.trim() !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const telefoneInvalido = telefone !== "" && telefone.length !== 10 && telefone.length !== 11;
  const pronto =
    etapa.tipo === "achou" &&
    nome.trim().length >= 2 &&
    Boolean(etapa.consulta.cnaePrincipal) &&
    !emailInvalido &&
    !telefoneInvalido;

  async function criar() {
    if (etapa.tipo !== "achou" || !pronto) return;
    const d = etapa.dados;
    const fd = new FormData();
    fd.set("tipo_pessoa", "juridica");
    fd.set("cpf_cnpj", cnpj);
    fd.set("nome", nome.trim());
    fd.set("razao_social", (d.razao_social ?? "").trim());
    fd.set("email", email.trim());
    fd.set("telefone", telefone);
    fd.set("cep", onlyDigits(String(d.cep ?? "")));
    fd.set("logradouro", d.logradouro ?? "");
    fd.set("numero", d.numero ?? "");
    fd.set("complemento", d.complemento ?? "");
    fd.set("bairro", d.bairro ?? "");
    fd.set("cidade", d.municipio ?? "");
    fd.set("uf", (d.uf ?? "").toUpperCase());
    fd.set("regime_tributario", etapa.consulta.regime);
    fd.set("cnae", etapa.consulta.cnaePrincipal ?? "");
    const g = consultaParaGravar(etapa.consulta, cnpj);
    fd.set("regime_consulta", g.regime_consulta ?? "");
    fd.set("regime_desde", g.regime_desde ?? "");
    fd.set("regime_consultado_em", g.regime_consultado_em ?? "");
    fd.set("declaracao_simples_recebida", "false");

    setSalvando(true);
    setErro(null);
    const res = await criarFornecedorPeloCnpj(fd);
    setSalvando(false);
    if (res.ok && res.fornecedor) {
      onCriado({ ...res.fornecedor, cpf_cnpj: cnpj });
      return;
    }
    if (!res.ok && res.duplicado) {
      setEtapa({ tipo: "duplicado", fornecedor: res.duplicado });
      return;
    }
    setErro(res.ok ? "Não foi possível criar o fornecedor." : res.message);
  }

  const situacao =
    etapa.tipo === "achou" ? String(etapa.dados.descricao_situacao_cadastral ?? "").toUpperCase() : "";

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
        <div className="space-y-1.5">
          <Label htmlFor="cnpj-rapido">CNPJ</Label>
          <div className="relative">
            <MaskedInput
              id="cnpj-rapido"
              mask="cnpj"
              autoFocus
              defaultValue={cnpj}
              onDigitsChange={aoDigitar}
              className={cn(
                etapa.tipo === "invalido" && "border-california-red ring-2 ring-california-red/15",
                etapa.tipo === "duplicado" && "border-amber-300 ring-[3px] ring-amber-500/10",
              )}
            />
            {etapa.tipo === "consultando" && (
              <span className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-california-red/30 border-t-california-red" />
            )}
          </div>
          {etapa.tipo === "digitando" && (
            <p className="text-xs text-muted-foreground">Buscamos na Receita assim que os 14 dígitos estiverem digitados.</p>
          )}
          {etapa.tipo === "consultando" && <p className="text-xs text-muted-foreground">Consultando a Receita…</p>}
          {etapa.tipo === "invalido" && <p className="text-xs text-california-red">CNPJ inválido. Confira os dígitos.</p>}
          {etapa.tipo === "nao_encontrado" && (
            <p className="text-xs text-california-red">CNPJ não encontrado na Receita Federal.</p>
          )}
          {etapa.tipo === "falhou" && (
            <p className="text-xs text-amber-700">
              Não foi possível consultar a Receita agora.{" "}
              <button
                type="button"
                onClick={() => void consultar(cnpj)}
                className="font-semibold underline underline-offset-2 hover:text-amber-900"
              >
                Tentar de novo
              </button>{" "}
              ou use o cadastro completo.
            </p>
          )}
          {etapa.tipo === "sem_regime" && (
            <p className="text-xs text-amber-700">A Receita não informou o regime deste CNPJ. Use o cadastro completo.</p>
          )}
        </div>

        {etapa.tipo === "duplicado" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3">
            <p className="min-w-0 text-[13px] text-amber-900">
              Este CNPJ já está cadastrado: <strong>{etapa.fornecedor.nome}</strong>.
            </p>
            <button
              type="button"
              onClick={() => onSelecionarExistente(etapa.fornecedor)}
              className="flex-none rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-[12.5px] font-semibold text-amber-900 hover:bg-amber-100"
            >
              Usar este fornecedor
            </button>
          </div>
        )}

        {etapa.tipo === "achou" && (
          <>
            {situacao && situacao !== "ATIVA" && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12.5px] text-amber-900">
                <AlertTriangle className="mt-px h-4 w-4 flex-none" />
                <span>Situação na Receita: {situacao}. Confirme antes de cadastrar.</span>
              </div>
            )}

            <dl className="grid grid-cols-[110px_1fr] gap-x-4 gap-y-2 rounded-lg border border-border bg-muted/30 px-4 py-3 text-[12.5px]">
              <dt className="text-muted-foreground">Razão social</dt>
              <dd className="min-w-0 font-medium text-foreground">{etapa.dados.razao_social || "—"}</dd>
              <dt className="text-muted-foreground">Endereço</dt>
              <dd className="min-w-0 text-foreground">{enderecoEmUmaLinha(etapa.dados) || "—"}</dd>
              <dt className="text-muted-foreground">Regime</dt>
              <dd className="text-foreground">
                {ROTULO_DO_REGIME[etapa.consulta.regime]}
                {mesAno(etapa.consulta.desde) && (
                  <span className="text-muted-foreground"> · desde {mesAno(etapa.consulta.desde)}</span>
                )}
              </dd>
              <dt className="text-muted-foreground">CNAE</dt>
              <dd className="min-w-0 text-foreground">
                {etapa.consulta.cnaePrincipal ? (
                  <>
                    {formatarCnae(etapa.consulta.cnaePrincipal)}
                    {cnaeDescricao && <span className="text-muted-foreground"> · {cnaeDescricao}</span>}
                  </>
                ) : (
                  <span className="text-amber-700">A Receita não informou. Use o cadastro completo.</span>
                )}
              </dd>
            </dl>

            <div className="space-y-1.5">
              <Label htmlFor="nome-rapido">Nome no sistema</Label>
              <Input id="nome-rapido" value={nome} maxLength={200} onChange={(e) => setNome(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                É o nome que aparece nas listas.
                {(etapa.dados.nome_fantasia ?? "").trim()
                  ? " Veio do nome fantasia."
                  : " A Receita não tem nome fantasia: veio da razão social."}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1.4fr_1fr]">
              <div className="space-y-1.5">
                <Label htmlFor="email-rapido">
                  E-mail <span className="font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <Input
                  id="email-rapido"
                  type="email"
                  value={email}
                  maxLength={200}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setDaReceita((a) => ({ ...a, email: false }));
                  }}
                  className={cn(emailInvalido && "border-california-red ring-2 ring-california-red/15")}
                />
                {emailInvalido ? (
                  <p className="text-xs text-california-red">E-mail inválido.</p>
                ) : daReceita.email ? (
                  <p className="text-xs text-muted-foreground">Veio da Receita. Pode ser o do contador.</p>
                ) : null}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="telefone-rapido">
                  Telefone <span className="font-normal text-muted-foreground">(opcional)</span>
                </Label>
                <MaskedInput
                  key={chaveTelefone}
                  id="telefone-rapido"
                  mask="telefone"
                  defaultValue={telefone}
                  onDigitsChange={(t) => {
                    setTelefone(t);
                    setDaReceita((a) => ({ ...a, telefone: false }));
                  }}
                  className={cn(telefoneInvalido && "border-california-red ring-2 ring-california-red/15")}
                />
                {telefoneInvalido ? (
                  <p className="text-xs text-california-red">Telefone com DDD: 10 ou 11 dígitos.</p>
                ) : daReceita.telefone ? (
                  <p className="text-xs text-muted-foreground">Veio da Receita.</p>
                ) : null}
              </div>
            </div>

            <div className="flex items-start gap-2 text-[12.5px] leading-snug text-muted-foreground">
              <Info className="mt-px h-4 w-4 flex-none" />
              <span>
                Conta e PIX ficam para depois, pelo lápis do campo. Sem eles, o título não sai pela remessa do banco.
              </span>
            </div>
          </>
        )}

        {erro && <p className="text-[12.5px] text-california-red">{erro}</p>}
      </div>

      <div className="flex flex-none flex-wrap items-center justify-between gap-3 border-t border-border bg-muted/30 px-5 py-3.5">
        <button
          type="button"
          onClick={() => onCadastroCompleto(cnpj)}
          disabled={salvando}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-60"
        >
          <FileText className="h-3.5 w-3.5" />
          Cadastro completo
        </button>
        <div className="ml-auto flex flex-none items-center gap-2.5">
          <button
            type="button"
            onClick={onCancelar}
            disabled={salvando}
            className="rounded-lg border border-border bg-white px-[18px] py-2.5 text-[13.5px] font-semibold text-foreground transition-colors hover:bg-accent disabled:opacity-60"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={criar}
            disabled={!pronto || salvando}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg bg-california-red px-[18px] py-2.5 text-[13.5px] font-semibold text-white transition-all",
              pronto && !salvando ? "shadow-brand hover:bg-california-red-hover" : "cursor-not-allowed opacity-45",
            )}
          >
            {salvando ? (
              <>
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                Salvando…
              </>
            ) : (
              <>
                <Check className="h-[15px] w-[15px]" />
                Criar e selecionar
              </>
            )}
          </button>
        </div>
      </div>
    </>
  );
}
