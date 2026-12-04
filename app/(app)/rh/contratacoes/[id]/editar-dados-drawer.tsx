"use client";

/**
 * Drawer de edição dos dados coletados da contratação. Usado pelo RH
 * quando o candidato preencheu algo errado no form público e precisamos
 * corrigir antes (ou depois) de gerar o contrato. Chama a action
 * `editarDadosContratacao` do server e, se o status for `contrato_gerado`,
 * oferece regerar o PDF na sequência — o regerar já lê do banco, então
 * o PDF sai com os valores novos.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { Pencil, AlertCircle, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { MaskedInput } from "@/components/ui/masked-input";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import { BANCOS_FEBRABAN } from "@/lib/dados/bancos-febraban";
import type { Contratacao } from "@/lib/types";
import { editarDadosContratacao, regerarContrato } from "../actions";

function formatarRg(raw: string): string {
  const cleaned = raw
    .replace(/[^0-9Xx]/g, "")
    .toUpperCase()
    .slice(0, 10);
  if (cleaned.length <= 2) return cleaned;
  if (cleaned.length <= 5) return `${cleaned.slice(0, 2)}.${cleaned.slice(2)}`;
  if (cleaned.length <= 8)
    return `${cleaned.slice(0, 2)}.${cleaned.slice(2, 5)}.${cleaned.slice(5)}`;
  return `${cleaned.slice(0, 2)}.${cleaned.slice(2, 5)}.${cleaned.slice(5, 8)}-${cleaned.slice(8)}`;
}

export function EditarDadosDrawer({
  contratacao,
}: {
  contratacao: Contratacao;
}) {
  const c = contratacao;
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [erro, setErro] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Record<string, string[]>
  >({});
  // Quando o status já é `contrato_gerado`, oferecemos regerar automático
  // depois do save. Default true pra evitar o esquecimento clássico:
  // editou, voltou pra tela, baixou PDF velho e mandou pra assinar.
  const [regerarDepois, setRegerarDepois] = React.useState(
    c.status === "contrato_gerado",
  );

  // Estados controlados (mesmo padrão do form público).
  const [cpf, setCpf] = React.useState(c.cpf ?? "");
  const [cnpj, setCnpj] = React.useState(c.cnpj ?? "");
  const [telefone, setTelefone] = React.useState(c.telefone ?? "");
  const [cep, setCep] = React.useState(c.cep ?? "");
  const [rg, setRg] = React.useState(c.rg ? formatarRg(c.rg) : "");
  const [dataNascimento, setDataNascimento] = React.useState(
    c.data_nascimento ?? "",
  );
  const [razaoSocial, setRazaoSocial] = React.useState(c.razao_social ?? "");
  const [logradouro, setLogradouro] = React.useState(c.logradouro ?? "");
  const [numero, setNumero] = React.useState(c.numero ?? "");
  const [complemento, setComplemento] = React.useState(c.complemento ?? "");
  const [bairro, setBairro] = React.useState(c.bairro ?? "");
  const [cidade, setCidade] = React.useState(c.cidade ?? "");
  const [uf, setUf] = React.useState(c.uf ?? "");
  const [buscandoCep, setBuscandoCep] = React.useState(false);
  const [erroCep, setErroCep] = React.useState<string | null>(null);

  const [bancoCodigo, setBancoCodigo] = React.useState<string | null>(
    c.banco_codigo ?? null,
  );
  const [agencia, setAgencia] = React.useState(c.agencia ?? "");
  const [agenciaDv, setAgenciaDv] = React.useState(c.agencia_dv ?? "");
  const [conta, setConta] = React.useState(c.conta ?? "");
  const [contaDv, setContaDv] = React.useState(c.conta_dv ?? "");
  const [tipoConta, setTipoConta] = React.useState<string>(c.tipo_conta ?? "");
  const [pixTipo, setPixTipo] = React.useState<string>(c.pix_tipo ?? "");
  const [pixChave, setPixChave] = React.useState(c.pix_chave ?? "");
  const [pixChaveDigitos, setPixChaveDigitos] = React.useState(
    c.pix_chave ?? "",
  );

  const bancosItems = React.useMemo(
    () =>
      BANCOS_FEBRABAN.map((b) => ({
        value: b.codigo,
        label: b.nome,
        descricao: `Código ${b.codigo}`,
        busca: b.codigo,
      })),
    [],
  );

  // Autopreenche endereço quando o CEP muda e completa 8 dígitos. Só
  // sobrescreve os campos se o usuário NÃO tiver alterado manualmente
  // depois — aqui simplificamos: trocou o CEP → traz do ViaCEP de novo.
  const cepInicialRef = React.useRef(c.cep ?? "");
  React.useEffect(() => {
    if (cep.length !== 8) {
      setErroCep(null);
      return;
    }
    // Não dispara ViaCEP pro CEP original que veio do banco — a gente
    // quer preservar o endereço que já está lá, só reagir a mudanças.
    if (cep === cepInicialRef.current) return;
    const controller = new AbortController();
    setBuscandoCep(true);
    setErroCep(null);
    fetch(`https://viacep.com.br/ws/${cep}/json/`, {
      signal: controller.signal,
    })
      .then((r) => r.json())
      .then((data) => {
        if (data.erro) {
          setErroCep("CEP não encontrado — preencha manualmente.");
          return;
        }
        const seguro = (v: unknown) =>
          typeof v === "string" && v !== "null" ? v : "";
        setLogradouro(seguro(data.logradouro));
        setBairro(seguro(data.bairro));
        setCidade(seguro(data.localidade));
        setUf(seguro(data.uf).toUpperCase());
      })
      .catch((e) => {
        if (e.name === "AbortError") return;
        setErroCep("Não conseguimos buscar o CEP — preencha manualmente.");
      })
      .finally(() => {
        setBuscandoCep(false);
      });
    return () => controller.abort();
  }, [cep]);

  React.useEffect(() => {
    // Ao trocar o tipo do PIX, zera a chave (a máscara muda).
    if (pixTipo !== (c.pix_tipo ?? "")) {
      setPixChave("");
      setPixChaveDigitos("");
    }
  }, [pixTipo, c.pix_tipo]);

  const ehPJ =
    c.tipo_contratacao === "pj" || c.tipo_contratacao === "clt_recibo";

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErro(null);
    setFieldErrors({});
    const fd = new FormData();
    fd.set("cpf", cpf);
    fd.set("cnpj", cnpj);
    fd.set("razao_social", razaoSocial);
    fd.set("rg", rg);
    fd.set("telefone", telefone);
    fd.set("data_nascimento", dataNascimento);
    fd.set("cep", cep);
    fd.set("logradouro", logradouro);
    fd.set("numero", numero);
    fd.set("complemento", complemento);
    fd.set("bairro", bairro);
    fd.set("cidade", cidade);
    fd.set("uf", uf);
    fd.set("agencia", agencia);
    fd.set("agencia_dv", agenciaDv);
    fd.set("conta", conta);
    fd.set("conta_dv", contaDv);
    if (tipoConta) fd.set("tipo_conta", tipoConta);
    if (pixTipo) fd.set("pix_tipo", pixTipo);
    if (bancoCodigo) {
      const banco = BANCOS_FEBRABAN.find((b) => b.codigo === bancoCodigo);
      fd.set("banco_codigo", bancoCodigo);
      fd.set("banco_nome", banco?.nome ?? "");
    }
    const pixMascarado =
      pixTipo === "cpf" || pixTipo === "cnpj" || pixTipo === "telefone";
    fd.set("pix_chave", pixMascarado ? pixChaveDigitos : pixChave);

    startTransition(async () => {
      const r = await editarDadosContratacao(c.id, fd);
      if (!r.ok) {
        setErro(r.message);
        if (r.fieldErrors) setFieldErrors(r.fieldErrors);
        return;
      }
      // Se pediu pra regerar depois, chama o regerar na sequência. Se
      // falhar, avisa mas deixa o status consistente (dado já foi salvo).
      if (regerarDepois && c.status === "contrato_gerado") {
        const rr = await regerarContrato(c.id);
        if (!rr.ok) {
          setErro(
            "Dados salvos, mas falhou ao regerar: " +
              (rr.message ?? "erro desconhecido"),
          );
          router.refresh();
          return;
        }
      }
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-2 rounded-lg border border-border bg-white px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
        >
          <Pencil className="h-4 w-4" />
          Editar dados
        </button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar dados do candidato</DialogTitle>
          <DialogDescription>
            Corrija qualquer campo que foi preenchido errado no formulário
            público. {c.status === "contrato_gerado"
              ? "O PDF do contrato pode ser regerado no fim."
              : "Quando o contrato for gerado, ele usará esses valores."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6 pt-2">
          {/* Documentos */}
          <section className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-california-red">
              Documentos
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="e_cpf">CPF</Label>
                <MaskedInput
                  id="e_cpf"
                  mask="cpf"
                  defaultValue={c.cpf ?? ""}
                  required
                  onDigitsChange={setCpf}
                />
                {fieldErrors.cpf?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_rg">RG</Label>
                <Input
                  id="e_rg"
                  value={rg}
                  onChange={(e) => setRg(formatarRg(e.target.value))}
                  required
                  maxLength={13}
                  placeholder="12.345.678-9"
                />
                {fieldErrors.rg?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_nasc">Data de nascimento</Label>
                <DatePicker
                  name="e_nasc_visual"
                  id="e_nasc"
                  comSeletorAnoMes
                  fromYear={1930}
                  toYear={new Date().getFullYear()}
                  defaultValue={c.data_nascimento ?? ""}
                  onDateChange={(d) =>
                    setDataNascimento(d ? d.toISOString().slice(0, 10) : "")
                  }
                />
                {fieldErrors.data_nascimento?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_tel">Telefone (celular)</Label>
                <MaskedInput
                  id="e_tel"
                  mask="telefone"
                  defaultValue={c.telefone ?? ""}
                  required
                  onDigitsChange={setTelefone}
                />
                {fieldErrors.telefone?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
            </div>
          </section>

          {ehPJ && (
            <section className="space-y-4">
              <h3 className="text-sm font-semibold uppercase tracking-wider text-california-red">
                Pessoa Jurídica
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="e_cnpj">CNPJ</Label>
                  <MaskedInput
                    id="e_cnpj"
                    mask="cnpj"
                    defaultValue={c.cnpj ?? ""}
                    required
                    onDigitsChange={setCnpj}
                  />
                  {fieldErrors.cnpj?.map((m, i) => (
                    <p key={i} className="text-xs text-california-red">
                      {m}
                    </p>
                  ))}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="e_rs">Razão Social</Label>
                  <Input
                    id="e_rs"
                    value={razaoSocial}
                    onChange={(e) => setRazaoSocial(e.target.value)}
                    required
                    maxLength={200}
                  />
                  {fieldErrors.razao_social?.map((m, i) => (
                    <p key={i} className="text-xs text-california-red">
                      {m}
                    </p>
                  ))}
                </div>
              </div>
            </section>
          )}

          <section className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-california-red">
              Endereço
            </h3>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="e_cep">
                  CEP {buscandoCep && (
                    <span className="text-xs text-muted-foreground">
                      — buscando...
                    </span>
                  )}
                </Label>
                <MaskedInput
                  id="e_cep"
                  mask="cep"
                  defaultValue={c.cep ?? ""}
                  required
                  onDigitsChange={setCep}
                />
                {erroCep && (
                  <p className="text-xs text-amber-700">{erroCep}</p>
                )}
                {fieldErrors.cep?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="e_log">Logradouro</Label>
                <Input
                  id="e_log"
                  value={logradouro}
                  onChange={(e) => setLogradouro(e.target.value)}
                  required
                  maxLength={200}
                  disabled={buscandoCep}
                />
                {fieldErrors.logradouro?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_num">Número</Label>
                <Input
                  id="e_num"
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  required
                  maxLength={20}
                />
                {fieldErrors.numero?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="e_comp">Complemento (opcional)</Label>
                <Input
                  id="e_comp"
                  value={complemento}
                  onChange={(e) => setComplemento(e.target.value)}
                  maxLength={100}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_bai">Bairro</Label>
                <Input
                  id="e_bai"
                  value={bairro}
                  onChange={(e) => setBairro(e.target.value)}
                  required
                  maxLength={100}
                  disabled={buscandoCep}
                />
                {fieldErrors.bairro?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_cid">Cidade</Label>
                <Input
                  id="e_cid"
                  value={cidade}
                  onChange={(e) => setCidade(e.target.value)}
                  required
                  maxLength={100}
                  disabled={buscandoCep}
                />
                {fieldErrors.cidade?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_uf">UF</Label>
                <Input
                  id="e_uf"
                  value={uf}
                  onChange={(e) => setUf(e.target.value.toUpperCase())}
                  required
                  maxLength={2}
                  className="uppercase"
                  disabled={buscandoCep}
                />
                {fieldErrors.uf?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-california-red">
              Dados para pagamento
            </h3>
            <p className="text-xs text-muted-foreground">
              Preencha a conta bancária <strong>OU</strong> o PIX.
            </p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="e_banco">Banco</Label>
                <Combobox
                  id="e_banco"
                  items={bancosItems}
                  value={bancoCodigo}
                  onChange={setBancoCodigo}
                  placeholder="Selecione o banco"
                  buscaPlaceholder="Buscar por nome ou código..."
                  limpavel
                  className={COMBOBOX_COMO_SELECT}
                />
                {fieldErrors.banco_codigo?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
              <div className="grid grid-cols-[1fr_60px] gap-2">
                <div className="space-y-2">
                  <Label htmlFor="e_ag">Agência</Label>
                  <Input
                    id="e_ag"
                    value={agencia}
                    onChange={(e) => setAgencia(e.target.value)}
                    maxLength={5}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="e_ag_dv">DV</Label>
                  <Input
                    id="e_ag_dv"
                    value={agenciaDv}
                    onChange={(e) => setAgenciaDv(e.target.value)}
                    maxLength={1}
                  />
                </div>
              </div>
              <div className="grid grid-cols-[1fr_60px] gap-2">
                <div className="space-y-2">
                  <Label htmlFor="e_cc">Conta</Label>
                  <Input
                    id="e_cc"
                    value={conta}
                    onChange={(e) => setConta(e.target.value)}
                    maxLength={12}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="e_cc_dv">DV</Label>
                  <Input
                    id="e_cc_dv"
                    value={contaDv}
                    onChange={(e) => setContaDv(e.target.value)}
                    maxLength={1}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_tipo_conta">Tipo de conta</Label>
                <Select value={tipoConta} onValueChange={setTipoConta}>
                  <SelectTrigger id="e_tipo_conta">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="corrente">Conta Corrente</SelectItem>
                    <SelectItem value="poupanca">Poupança</SelectItem>
                    <SelectItem value="pagamento">Conta Pagamento</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="e_pix_tipo">Tipo do PIX</Label>
                <Select value={pixTipo} onValueChange={setPixTipo}>
                  <SelectTrigger id="e_pix_tipo">
                    <SelectValue placeholder="Selecione" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="cpf">CPF</SelectItem>
                    <SelectItem value="cnpj">CNPJ</SelectItem>
                    <SelectItem value="email">E-mail</SelectItem>
                    <SelectItem value="telefone">Telefone</SelectItem>
                    <SelectItem value="aleatoria">Chave aleatória</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 md:col-span-2">
                <Label htmlFor="e_pix_chave">Chave PIX</Label>
                {pixTipo === "cpf" ? (
                  <MaskedInput
                    id="e_pix_chave"
                    mask="cpf"
                    defaultValue={c.pix_tipo === "cpf" ? c.pix_chave ?? "" : ""}
                    onDigitsChange={setPixChaveDigitos}
                  />
                ) : pixTipo === "cnpj" ? (
                  <MaskedInput
                    id="e_pix_chave"
                    mask="cnpj"
                    defaultValue={c.pix_tipo === "cnpj" ? c.pix_chave ?? "" : ""}
                    onDigitsChange={setPixChaveDigitos}
                  />
                ) : pixTipo === "telefone" ? (
                  <MaskedInput
                    id="e_pix_chave"
                    mask="telefone"
                    defaultValue={
                      c.pix_tipo === "telefone" ? c.pix_chave ?? "" : ""
                    }
                    onDigitsChange={setPixChaveDigitos}
                  />
                ) : (
                  <Input
                    id="e_pix_chave"
                    value={pixChave}
                    onChange={(e) => setPixChave(e.target.value)}
                    maxLength={200}
                    disabled={!pixTipo}
                  />
                )}
                {fieldErrors.pix_chave?.map((m, i) => (
                  <p key={i} className="text-xs text-california-red">
                    {m}
                  </p>
                ))}
              </div>
            </div>
          </section>

          {c.status === "contrato_gerado" && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={regerarDepois}
                  onChange={(e) => setRegerarDepois(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-amber-500 text-amber-700 focus:ring-amber-500"
                />
                <div>
                  <p className="text-sm font-medium text-amber-900">
                    Regerar o PDF do contrato depois de salvar
                  </p>
                  <p className="text-xs text-amber-800">
                    O PDF já gerado será sobrescrito com os valores novos. Não
                    precisa clicar em “Regerar contrato” depois.
                  </p>
                </div>
              </label>
            </div>
          )}

          {erro && (
            <div className="flex items-start gap-2 rounded-xl border border-california-red/20 bg-california-red/5 px-4 py-3 text-sm text-california-red">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{erro}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending}
              className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover disabled:opacity-50 transition-colors"
            >
              {pending && <Loader2 className="h-4 w-4 animate-spin" />}
              {pending
                ? regerarDepois
                  ? "Salvando e regerando..."
                  : "Salvando..."
                : regerarDepois && c.status === "contrato_gerado"
                  ? "Salvar e regerar contrato"
                  : "Salvar alterações"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
