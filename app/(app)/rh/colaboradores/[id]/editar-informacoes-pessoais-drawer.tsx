"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Pencil } from "lucide-react";
import {
  Dialog,
  DialogTrigger,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DrawerContent,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MaskedInput } from "@/components/ui/masked-input";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Colaborador } from "@/lib/types";
import {
  estadoCivilLabel,
  etniaLabel,
  generoIdentidadeLabel,
  orientacaoSexualLabel,
  pcdOpcaoLabel,
  tamanhoCamisetaLabel,
} from "@/lib/types";
import { salvarInformacoesPessoaisColaborador } from "../actions";

const NONE = "__none__";

export type SecaoInformacoes =
  | "pessoais"
  | "endereco"
  | "diversidade"
  | "emergencia";

export function EditarInformacoesPessoaisDrawer({
  colaborador,
  secaoInicial = "pessoais",
  triggerLabel = "Editar",
}: {
  colaborador: Colaborador;
  secaoInicial?: SecaoInformacoes;
  triggerLabel?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<
    Record<string, string[]>
  >({});

  // --- State dos campos (estados independentes pra Select/Date/Mask).
  const [nomePreferido, setNomePreferido] = React.useState(
    colaborador.nome_preferido ?? "",
  );
  const [dataNasc, setDataNasc] = React.useState(
    colaborador.data_nascimento ?? "",
  );
  const [cidadeOrigem, setCidadeOrigem] = React.useState(
    colaborador.cidade_origem ?? "",
  );
  const [estadoCivil, setEstadoCivil] = React.useState(
    colaborador.estado_civil ?? "",
  );
  const [tamCamiseta, setTamCamiseta] = React.useState(
    colaborador.tamanho_camiseta ?? "",
  );
  const [rg, setRg] = React.useState(colaborador.rg ?? "");
  const [cep, setCep] = React.useState(colaborador.cep ?? "");
  const [logradouro, setLogradouro] = React.useState(
    colaborador.logradouro ?? "",
  );
  const [numero, setNumero] = React.useState(colaborador.numero ?? "");
  const [complemento, setComplemento] = React.useState(
    colaborador.complemento ?? "",
  );
  const [bairro, setBairro] = React.useState(colaborador.bairro ?? "");
  const [cidade, setCidade] = React.useState(colaborador.cidade ?? "");
  const [uf, setUf] = React.useState(colaborador.uf ?? "");
  const [etnia, setEtnia] = React.useState(colaborador.etnia ?? "");
  const [generoIdent, setGeneroIdent] = React.useState(
    colaborador.genero_identidade ?? "",
  );
  const [orientSexual, setOrientSexual] = React.useState(
    colaborador.orientacao_sexual ?? "",
  );
  const [pcd, setPcd] = React.useState(colaborador.pcd ?? "");
  const [pcdDescricao, setPcdDescricao] = React.useState(
    colaborador.pcd_descricao ?? "",
  );
  const [vegetariano, setVegetariano] = React.useState<"sim" | "nao" | "">(
    colaborador.vegetariano === true
      ? "sim"
      : colaborador.vegetariano === false
        ? "nao"
        : "",
  );
  const [restricaoAlimentar, setRestricaoAlimentar] = React.useState(
    colaborador.restricao_alimentar ?? "",
  );
  const [observacaoSaude, setObservacaoSaude] = React.useState(
    colaborador.observacao_saude ?? "",
  );
  const [emergNome, setEmergNome] = React.useState(
    colaborador.emergencia_nome ?? "",
  );
  const [emergParentesco, setEmergParentesco] = React.useState(
    colaborador.emergencia_parentesco ?? "",
  );
  const [emergTelefone, setEmergTelefone] = React.useState(
    colaborador.emergencia_telefone ?? "",
  );
  const [hobbies, setHobbies] = React.useState(colaborador.hobbies ?? "");
  const [curiosidade, setCuriosidade] = React.useState(
    colaborador.curiosidade ?? "",
  );

  const refPessoais = React.useRef<HTMLDivElement>(null);
  const refEndereco = React.useRef<HTMLDivElement>(null);
  const refDiversidade = React.useRef<HTMLDivElement>(null);
  const refEmergencia = React.useRef<HTMLDivElement>(null);

  // Ao abrir, scrolla para a seção de interesse.
  React.useEffect(() => {
    if (!open) return;
    const alvo =
      secaoInicial === "endereco"
        ? refEndereco
        : secaoInicial === "diversidade"
          ? refDiversidade
          : secaoInicial === "emergencia"
            ? refEmergencia
            : refPessoais;
    const id = window.setTimeout(() => {
      alvo.current?.scrollIntoView({ behavior: "auto", block: "start" });
    }, 50);
    return () => window.clearTimeout(id);
  }, [open, secaoInicial]);

  function resetar() {
    setError(null);
    setFieldErrors({});
    setNomePreferido(colaborador.nome_preferido ?? "");
    setDataNasc(colaborador.data_nascimento ?? "");
    setCidadeOrigem(colaborador.cidade_origem ?? "");
    setEstadoCivil(colaborador.estado_civil ?? "");
    setTamCamiseta(colaborador.tamanho_camiseta ?? "");
    setRg(colaborador.rg ?? "");
    setCep(colaborador.cep ?? "");
    setLogradouro(colaborador.logradouro ?? "");
    setNumero(colaborador.numero ?? "");
    setComplemento(colaborador.complemento ?? "");
    setBairro(colaborador.bairro ?? "");
    setCidade(colaborador.cidade ?? "");
    setUf(colaborador.uf ?? "");
    setEtnia(colaborador.etnia ?? "");
    setGeneroIdent(colaborador.genero_identidade ?? "");
    setOrientSexual(colaborador.orientacao_sexual ?? "");
    setPcd(colaborador.pcd ?? "");
    setPcdDescricao(colaborador.pcd_descricao ?? "");
    setVegetariano(
      colaborador.vegetariano === true
        ? "sim"
        : colaborador.vegetariano === false
          ? "nao"
          : "",
    );
    setRestricaoAlimentar(colaborador.restricao_alimentar ?? "");
    setObservacaoSaude(colaborador.observacao_saude ?? "");
    setEmergNome(colaborador.emergencia_nome ?? "");
    setEmergParentesco(colaborador.emergencia_parentesco ?? "");
    setEmergTelefone(colaborador.emergencia_telefone ?? "");
    setHobbies(colaborador.hobbies ?? "");
    setCuriosidade(colaborador.curiosidade ?? "");
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetar();
    setOpen(next);
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    const fd = new FormData();
    fd.set("nome_preferido", nomePreferido);
    fd.set("data_nascimento", dataNasc);
    fd.set("cidade_origem", cidadeOrigem);
    fd.set("estado_civil", estadoCivil);
    fd.set("tamanho_camiseta", tamCamiseta);
    fd.set("rg", rg);
    fd.set("cep", cep);
    fd.set("logradouro", logradouro);
    fd.set("numero", numero);
    fd.set("complemento", complemento);
    fd.set("bairro", bairro);
    fd.set("cidade", cidade);
    fd.set("uf", uf);
    fd.set("etnia", etnia);
    fd.set("genero_identidade", generoIdent);
    fd.set("orientacao_sexual", orientSexual);
    fd.set("pcd", pcd);
    fd.set("pcd_descricao", pcdDescricao);
    fd.set("vegetariano", vegetariano);
    fd.set("restricao_alimentar", restricaoAlimentar);
    fd.set("observacao_saude", observacaoSaude);
    fd.set("emergencia_nome", emergNome);
    fd.set("emergencia_parentesco", emergParentesco);
    fd.set("emergencia_telefone", emergTelefone);
    fd.set("hobbies", hobbies);
    fd.set("curiosidade", curiosidade);

    startTransition(async () => {
      const res = await salvarInformacoesPessoaisColaborador(
        colaborador.id,
        fd,
      );
      if (!res.ok) {
        setError(res.message);
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  function erros(campo: string): React.ReactNode {
    const msgs = fieldErrors[campo];
    if (!msgs || msgs.length === 0) return null;
    return msgs.map((m, i) => (
      <p key={i} className="text-xs text-california-red">
        {m}
      </p>
    ));
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
        >
          <Pencil className="h-3.5 w-3.5" />
          {triggerLabel}
        </button>
      </DialogTrigger>
      <DrawerContent>
        <DialogHeader className="border-b border-border p-6">
          <DialogTitle>Editar informações pessoais</DialogTitle>
          <DialogDescription>
            Dados coletados pelo colaborador no modal de boas-vindas. Você
            pode atualizar aqui quando o colaborador trouxer uma correção.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex-1 flex flex-col overflow-hidden"
        >
          <div className="flex-1 overflow-y-auto p-6 space-y-8">
            {/* Pessoais ---------------------------------------- */}
            <section ref={refPessoais} className="space-y-4">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                Informações pessoais
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="nome_preferido">Nome preferido</Label>
                  <Input
                    id="nome_preferido"
                    value={nomePreferido}
                    maxLength={120}
                    onChange={(e) => setNomePreferido(e.target.value)}
                    placeholder="Apelido ou nome social"
                  />
                  {erros("nome_preferido")}
                </div>
                <div className="space-y-2">
                  <Label>Data de nascimento</Label>
                  <DatePicker
                    name="data_nascimento_visual"
                    defaultValue={dataNasc}
                    onDateChange={(d) =>
                      setDataNasc(d ? d.toISOString().slice(0, 10) : "")
                    }
                  />
                  {erros("data_nascimento")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cidade_origem">Cidade de origem</Label>
                  <Input
                    id="cidade_origem"
                    value={cidadeOrigem}
                    maxLength={120}
                    onChange={(e) => setCidadeOrigem(e.target.value)}
                  />
                  {erros("cidade_origem")}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="estado_civil">Estado civil</Label>
                  <Select
                    value={estadoCivil || NONE}
                    onValueChange={(v) =>
                      setEstadoCivil(v === NONE ? "" : (v as any))
                    }
                  >
                    <SelectTrigger id="estado_civil">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não informado</SelectItem>
                      {(
                        [
                          "solteiro",
                          "casado",
                          "uniao_estavel",
                          "divorciado",
                          "viuvo",
                          "separado",
                        ] as const
                      ).map((v) => (
                        <SelectItem key={v} value={v}>
                          {estadoCivilLabel(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="tamanho_camiseta">Tamanho de camiseta</Label>
                  <Select
                    value={tamCamiseta || NONE}
                    onValueChange={(v) =>
                      setTamCamiseta(v === NONE ? "" : (v as any))
                    }
                  >
                    <SelectTrigger id="tamanho_camiseta">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não informado</SelectItem>
                      {(
                        ["pp", "p", "m", "g", "gg", "xg", "xxg"] as const
                      ).map((v) => (
                        <SelectItem key={v} value={v}>
                          {tamanhoCamisetaLabel(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="rg">RG</Label>
                  <Input
                    id="rg"
                    value={rg}
                    maxLength={30}
                    onChange={(e) => setRg(e.target.value)}
                  />
                  {erros("rg")}
                </div>
              </div>
            </section>

            {/* Endereço ---------------------------------------- */}
            <section ref={refEndereco} className="space-y-4">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                Endereço residencial
              </h3>
              <div className="grid gap-4 md:grid-cols-6">
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="cep">CEP</Label>
                  <MaskedInput
                    id="cep"
                    mask="cep"
                    defaultValue={cep}
                    onDigitsChange={setCep}
                  />
                  {erros("cep")}
                </div>
                <div className="space-y-2 md:col-span-4">
                  <Label htmlFor="logradouro">Logradouro</Label>
                  <Input
                    id="logradouro"
                    value={logradouro}
                    maxLength={200}
                    onChange={(e) => setLogradouro(e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-1">
                  <Label htmlFor="numero">Número</Label>
                  <Input
                    id="numero"
                    value={numero}
                    maxLength={20}
                    onChange={(e) => setNumero(e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="complemento">Complemento</Label>
                  <Input
                    id="complemento"
                    value={complemento}
                    maxLength={100}
                    onChange={(e) => setComplemento(e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-3">
                  <Label htmlFor="bairro">Bairro</Label>
                  <Input
                    id="bairro"
                    value={bairro}
                    maxLength={100}
                    onChange={(e) => setBairro(e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-5">
                  <Label htmlFor="cidade">Cidade</Label>
                  <Input
                    id="cidade"
                    value={cidade}
                    maxLength={120}
                    onChange={(e) => setCidade(e.target.value)}
                  />
                </div>
                <div className="space-y-2 md:col-span-1">
                  <Label htmlFor="uf">UF</Label>
                  <Input
                    id="uf"
                    value={uf}
                    maxLength={2}
                    onChange={(e) => setUf(e.target.value.toUpperCase())}
                  />
                  {erros("uf")}
                </div>
              </div>
            </section>

            {/* Diversidade + saúde ----------------------------- */}
            <section ref={refDiversidade} className="space-y-4">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                Diversidade e saúde
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="etnia">Etnia (autodeclaração)</Label>
                  <Select
                    value={etnia || NONE}
                    onValueChange={(v) =>
                      setEtnia(v === NONE ? "" : (v as any))
                    }
                  >
                    <SelectTrigger id="etnia">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não informado</SelectItem>
                      {(
                        [
                          "branca",
                          "preta",
                          "parda",
                          "amarela",
                          "indigena",
                          "prefiro_nao_informar",
                        ] as const
                      ).map((v) => (
                        <SelectItem key={v} value={v}>
                          {etniaLabel(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="genero_identidade">
                    Identidade de gênero
                  </Label>
                  <Select
                    value={generoIdent || NONE}
                    onValueChange={(v) =>
                      setGeneroIdent(v === NONE ? "" : (v as any))
                    }
                  >
                    <SelectTrigger id="genero_identidade">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não informado</SelectItem>
                      {(
                        [
                          "mulher_cis",
                          "mulher_trans",
                          "homem_cis",
                          "homem_trans",
                          "nao_binario",
                          "outro",
                          "prefiro_nao_informar",
                        ] as const
                      ).map((v) => (
                        <SelectItem key={v} value={v}>
                          {generoIdentidadeLabel(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="orientacao_sexual">
                    Orientação sexual/afetiva
                  </Label>
                  <Select
                    value={orientSexual || NONE}
                    onValueChange={(v) =>
                      setOrientSexual(v === NONE ? "" : (v as any))
                    }
                  >
                    <SelectTrigger id="orientacao_sexual">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não informado</SelectItem>
                      {(
                        [
                          "heterossexual",
                          "homossexual",
                          "bissexual",
                          "assexual",
                          "pansexual",
                          "outro",
                          "prefiro_nao_informar",
                        ] as const
                      ).map((v) => (
                        <SelectItem key={v} value={v}>
                          {orientacaoSexualLabel(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pcd">Pessoa com deficiência (PCD)</Label>
                  <Select
                    value={pcd || NONE}
                    onValueChange={(v) =>
                      setPcd(v === NONE ? "" : (v as any))
                    }
                  >
                    <SelectTrigger id="pcd">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não informado</SelectItem>
                      {(
                        ["nao", "sim", "prefiro_nao_informar"] as const
                      ).map((v) => (
                        <SelectItem key={v} value={v}>
                          {pcdOpcaoLabel(v)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {pcd === "sim" && (
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="pcd_descricao">Qual deficiência?</Label>
                    <Textarea
                      id="pcd_descricao"
                      value={pcdDescricao}
                      maxLength={500}
                      rows={2}
                      onChange={(e) => setPcdDescricao(e.target.value)}
                    />
                    {erros("pcd_descricao")}
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="vegetariano">Vegetariano(a)?</Label>
                  <Select
                    value={vegetariano || NONE}
                    onValueChange={(v) =>
                      setVegetariano(
                        v === NONE ? "" : (v as "sim" | "nao"),
                      )
                    }
                  >
                    <SelectTrigger id="vegetariano">
                      <SelectValue placeholder="Selecione" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Não informado</SelectItem>
                      <SelectItem value="sim">Sim</SelectItem>
                      <SelectItem value="nao">Não</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="restricao_alimentar">
                    Restrição alimentar
                  </Label>
                  <Input
                    id="restricao_alimentar"
                    value={restricaoAlimentar}
                    maxLength={200}
                    onChange={(e) => setRestricaoAlimentar(e.target.value)}
                    placeholder="Alergia a frutos do mar, por exemplo"
                  />
                </div>
                <div className="space-y-2 md:col-span-2">
                  <Label htmlFor="observacao_saude">Observações de saúde</Label>
                  <Textarea
                    id="observacao_saude"
                    value={observacaoSaude}
                    maxLength={1000}
                    rows={2}
                    onChange={(e) => setObservacaoSaude(e.target.value)}
                  />
                </div>
              </div>
            </section>

            {/* Emergência + sobre ------------------------------ */}
            <section ref={refEmergencia} className="space-y-4">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                Contato de emergência e sobre a pessoa
              </h3>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="emergencia_nome">Nome do contato</Label>
                  <Input
                    id="emergencia_nome"
                    value={emergNome}
                    maxLength={120}
                    onChange={(e) => setEmergNome(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="emergencia_parentesco">Parentesco</Label>
                  <Input
                    id="emergencia_parentesco"
                    value={emergParentesco}
                    maxLength={60}
                    onChange={(e) => setEmergParentesco(e.target.value)}
                    placeholder="Mãe, pai, irmão..."
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="emergencia_telefone">Telefone</Label>
                  <MaskedInput
                    id="emergencia_telefone"
                    mask="telefone"
                    defaultValue={emergTelefone}
                    onDigitsChange={setEmergTelefone}
                  />
                  {erros("emergencia_telefone")}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="hobbies">Hobbies</Label>
                <Textarea
                  id="hobbies"
                  value={hobbies}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setHobbies(e.target.value)}
                  placeholder="O que gosta de fazer nas horas vagas"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="curiosidade">Curiosidade</Label>
                <Textarea
                  id="curiosidade"
                  value={curiosidade}
                  maxLength={500}
                  rows={2}
                  onChange={(e) => setCuriosidade(e.target.value)}
                />
              </div>
            </section>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-california-red/20 bg-california-red/5 px-4 py-3 text-sm text-california-red">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-border p-4">
            <button
              type="button"
              onClick={() => handleOpenChange(false)}
              className="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-muted transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={pending}
              className="rounded-lg bg-california-red px-4 py-2 text-sm font-medium text-white hover:bg-california-red/90 disabled:opacity-50 transition-colors"
            >
              {pending ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      </DrawerContent>
    </Dialog>
  );
}
