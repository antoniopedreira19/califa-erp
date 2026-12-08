"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, Plus, Save } from "lucide-react";
import {
  CampoCliente,
  type ClienteDoCampo,
  type MarcaNova,
} from "@/app/(app)/clientes/campo-cliente";
import type { ProdutoOption } from "../projeto-form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DatePicker } from "@/components/ui/date-picker";
import { Combobox, COMBOBOX_COMO_SELECT } from "@/components/ui/combobox";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Lock } from "lucide-react";
import { format } from "date-fns";
import { OBSERVACOES_MAX } from "@/lib/validations/abertura-job";
import {
  modeloEfetivoDaPlanilha,
  type CategoriaDominio,
  type CategoriaModeloPlanilha,
  type Orcamento,
  type PlanilhaDaMidia,
  type Profile,
  type Regional,
} from "@/lib/types";
import { orcamentoSchema } from "@/lib/validations/orcamentos";
import {
  categoriasDoServico,
  servicoTemCategoriaExclusiva,
  type CategoriaParaServico,
} from "@/lib/categorias-do-servico";
import {
  dataIsoValida,
  erroDoPeriodoDaCampanha,
  erroDoPeriodoMensal,
  fimDoTrimestre,
  mesmoTrimestre,
} from "@/lib/calculos/meses-trimestre";
import { CidadeCombobox, type CidadeOption } from "../cidade-combobox";
import { MesesDoPeriodo } from "./meses-do-periodo";
import { gpDeFora, itensDeGp, type GpParaEscolha } from "@/lib/gps-para-escolha";
import {
  atualizarOrcamento,
  criarOrcamento,
  type ActionResult,
} from "./actions";

/** Os campos do orçamento sem nada de banco — o que o formulário entrega
 *  à visão agregada, que cria o orçamento na hora (decisão 148). */
export interface DadosOrcamento {
  nome: string;
  categoria_id: string;
  servico_id: string;
  /** Cliente e marca do orçamento (decisão 215). */
  cliente_id: string;
  produto_id: string;
  descritivo: string | null;
  regional_id: string;
  cidade_id: string;
  /** Nome da cidade escolhida. Vai junto porque quem consome o rascunho
   *  não tem mais a lista completa para resolver o id — o combobox busca
   *  no servidor e só ele conhece o par. */
  cidade_nome: string;
  gp_responsavel_id: string;
  produtor_id: string;
  data_inicio_prevista: string | null;
  data_fim_prevista: string | null;
  /** Decisão 287: a planilha escolhida no serviço Mídia; `null` nos
   *  outros serviços. Obrigatória no tipo: campo opcional em dado montado à
   *  mão some em silêncio (CLAUDE.md). */
  planilha_midia: PlanilhaDaMidia | null;
}

interface Props {
  projetoId: string;
  orcamento?: Orcamento;
  /** Categorias de escopo `orcamento`, com o modelo de planilha e o
   *  serviço exclusivo (decisão 078): é por eles que o formulário sabe
   *  travar a categoria do Fee e do Always On. */
  categorias: CategoriaParaServico[];
  /** Opções de Serviço — `categorias_dominio` de escopo `projeto`. Lista
   *  diferente das categorias acima; o campo desceu do projeto em
   *  02/09/2026. */
  servicos: Pick<CategoriaDominio, "id" | "nome" | "investimento_interno">[];
  /** Modelo de planilha que o orçamento em edição usa HOJE. Vem de fora
   *  porque a categoria atual pode estar inativa e fora da lista acima —
   *  e é comparando com ele que o formulário pede a confirmação da troca
   *  de planilha. Ausente na criação. */
  modeloPlanilhaAtual?: CategoriaModeloPlanilha;
  /** Decisão 287, na edição: quantos itens a planilha tem (todas as
   *  versões) — com itens, trocar a planilha pede confirmação, porque os
   *  apaga — e se ela já está travada (versão aprovada ou job). */
  itensNaPlanilha?: number;
  planilhaTravada?: boolean;
  /** Nome do projeto de origem. O campo aparece travado no formulário:
   *  quem chegou aqui já escolheu o projeto. Sem o código do projeto, que
   *  não aparece para o usuário (pedido do Tiago, 27/10/2026). */
  projetoNome?: string;
  /** Só as regionais cadastradas no projeto — a peça não sai da praça
   *  que a iniciativa cobre. */
  regionaisDoProjeto: Pick<Regional, "id" | "nome">[];
  /** Cliente e marca são do orçamento (decisão 215): os clientes ativos
   *  (o campo busca por nome e sigla) e as marcas ativas de todos eles —
   *  o campo Marca filtra pelo cliente escolhido. */
  clientes: ClienteDoCampo[];
  produtos: ProdutoOption[];
  /** Cliente e marca do último orçamento do projeto: o novo nasce com
   *  eles. Nulo no primeiro orçamento do projeto e na edição. */
  sugestao: { clienteId: string; marcaId: string; orcamentoNome: string } | null;
  /** `cadastros.clientes.inline` (cadastrar cliente e o "+" da Marca) e
   *  `cadastros.clientes.editar`. */
  podeCadastrarCliente: boolean;
  podeEditarCliente: boolean;
  /** Primeiras cidades do cadastro, só para o combobox não abrir vazio —
   *  o resto é buscado no servidor a cada digitação. */
  cidadesIniciais: CidadeOption[];
  /** Cidade já gravada no orçamento, com o nome resolvido no servidor.
   *  Sem ela o combobox abriria sem rótulo em edição. */
  cidadeAtual?: CidadeOption | null;
  /** Quem pode ser GP: os GPs do projeto primeiro, e os outros GPs — quem
   *  vem de fora entra no projeto ao salvar (decisão 176). */
  gps: GpParaEscolha[];
  /** Só quem tem o papel Produtor (`listarProdutoresAtivos`, 13/10/2026).
   *  Na edição, quem chama acrescenta o produtor já gravado, se ele não
   *  tiver o papel — senão o campo abriria vazio. */
  produtores: Pick<Profile, "id" | "nome">[];
  onSuccess?: () => void;
  onCancel?: () => void;
  /** Presente ⇒ o formulário não grava nada: valida com o mesmo schema e
   *  devolve os campos para quem chamou. Quem chama pode gravar e devolver
   *  uma Promise: o botão fica em "salvando" até ela resolver, e uma recusa
   *  do servidor aparece no formulário sem perder o que foi preenchido — é
   *  assim que a visão agregada cria o orçamento na hora (decisão 148). */
  onRascunho?: (
    dados: DadosOrcamento,
  ) =>
    | void
    | Promise<{ ok: false; message: string; fieldErrors?: Record<string, string[]> } | void>;
  /** Rótulo do botão de envio. O padrão serve à tela de sempre. */
  rotuloSubmit?: string;
}

/** A lista de GP e de produtor nunca fica mais estreita que 280px. No
 *  editor lateral o campo tem metade da gaveta, e a lista na largura dele
 *  cortava os nomes longos ("Mina Santana Moura An…"). */
const LARGURA_LISTA_DE_PESSOAS =
  "w-[max(var(--radix-popover-trigger-width),280px)]";

/** Qual confirmação a troca de categoria pede, se pedir. */
type TrocaDePlanilha = "entra_no_mensal" | "sai_do_mensal" | null;

/** O que a confirmação precisa dizer: a troca de planilha, a passagem para
 *  o serviço Interno (decisão 105), ou as duas juntas. */
interface Confirmacao {
  planilha: TrocaDePlanilha;
  entraNoInterno: boolean;
}

export function OrcamentoForm({
  projetoId,
  orcamento,
  categorias,
  servicos,
  modeloPlanilhaAtual,
  itensNaPlanilha = 0,
  planilhaTravada = false,
  projetoNome,
  regionaisDoProjeto,
  clientes,
  produtos,
  sugestao,
  podeCadastrarCliente,
  podeEditarCliente,
  cidadesIniciais,
  cidadeAtual,
  gps,
  produtores,
  onSuccess,
  onCancel,
  onRascunho,
  rotuloSubmit,
}: Props) {
  const router = useRouter();
  const isEdit = Boolean(orcamento);
  const [pending, startTransition] = React.useTransition();
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[]>>({});
  // Categoria é obrigatória desde 17/08/2026: sem opção "Sem categoria",
  // estado inicial vazio mostra o placeholder e o Zod cobra a escolha.
  const [categoriaId, setCategoriaId] = React.useState(
    orcamento?.categoria_id ?? "",
  );
  const [servicoId, setServicoId] = React.useState(orcamento?.servico_id ?? "");
  const [descritivo, setDescritivo] = React.useState(
    orcamento?.descritivo ?? "",
  );
  const [regionalId, setRegionalId] = React.useState(orcamento?.regional_id ?? "");

  // Cliente e marca do orçamento (decisão 215). O orçamento novo nasce
  // com os do último orçamento do projeto; a edição, com os gravados.
  const [clientesLocais, setClientesLocais] = React.useState<ClienteDoCampo[]>(() => clientes);
  const [produtosLocais, setProdutosLocais] = React.useState<ProdutoOption[]>(() => produtos);
  const [clienteId, setClienteId] = React.useState<string>(
    orcamento?.cliente_id ?? sugestao?.clienteId ?? "",
  );
  const [marcaId, setMarcaId] = React.useState<string>(
    orcamento?.produto_id ?? sugestao?.marcaId ?? "",
  );
  const [abrirMarcas, setAbrirMarcas] = React.useState(false);
  const marcasDoCliente = produtosLocais.filter((m) => m.cliente_id === clienteId);
  const siglaDoCliente = clientesLocais.find((c) => c.id === clienteId)?.codigo_curto ?? null;
  const veioDaSugestao = !isEdit && sugestao !== null && clienteId === sugestao.clienteId;
  /** Trocar o cliente troca a marca: a única dele, ou a geral (PRD-01). */
  function trocarCliente(id: string) {
    setClienteId(id);
    const doNovo = produtosLocais.filter((m) => m.cliente_id === id);
    setMarcaId(doNovo.length === 1 ? doNovo[0].id : (doNovo.find((m) => m.padrao)?.id ?? ""));
  }
  /** O cliente criado ou editado pelo campo entra na lista na hora, com as
   *  marcas que nasceram com ele. */
  function absorverCadastro(cliente: ClienteDoCampo, marcas: MarcaNova[]) {
    setClientesLocais((atual) =>
      atual.some((c) => c.id === cliente.id)
        ? atual.map((c) => (c.id === cliente.id ? { ...c, ...cliente } : c))
        : [...atual, cliente].sort((a, b) =>
            a.nome_fantasia.localeCompare(b.nome_fantasia, "pt-BR"),
          ),
    );
    setProdutosLocais((atual) => [
      ...atual.filter((p) => p.cliente_id !== cliente.id),
      ...marcas.map((m) => ({
        id: m.id,
        nome: m.nome,
        codigo: m.codigo,
        cliente_id: cliente.id,
        padrao: m.padrao,
      })),
    ]);
  }
  /** A marca criada pelo "+": entra na lista e já fica escolhida. */
  function absorverMarca(marca: { id: string; nome: string; codigo: string }) {
    if (!clienteId) return;
    setProdutosLocais((atual) => [...atual, { ...marca, cliente_id: clienteId, padrao: false }]);
    setMarcaId(marca.id);
  }
  const [cidade, setCidade] = React.useState<CidadeOption | null>(
    cidadeAtual ?? null,
  );
  const [gpId, setGpId] = React.useState(orcamento?.gp_responsavel_id ?? "");
  const [produtorId, setProdutorId] = React.useState(orcamento?.produtor_id ?? "");
  // O período entra em estado só para a conferência do modelo mensal: o
  // DatePicker continua mandando o valor pelo campo escondido de sempre.
  const [inicio, setInicio] = React.useState(orcamento?.data_inicio_prevista ?? "");
  const [fim, setFim] = React.useState(orcamento?.data_fim_prevista ?? "");

  // Decisão 287: a planilha do serviço Mídia. Na edição, a de hoje (a
  // gravada ou a que a categoria dá ao orçamento de antes); no novo,
  // nenhuma até alguém escolher — sem padrão (Tiago, 25/11/2026).
  const planilhaDeHoje: PlanilhaDaMidia | null = isEdit
    ? modeloPlanilhaAtual === "midia_off"
      ? "midia"
      : "tradicional"
    : null;
  const [planilha, setPlanilha] = React.useState<PlanilhaDaMidia | null>(planilhaDeHoje);
  // Trocar a planilha de um orçamento com itens apaga os itens: o FormData
  // espera aqui até o "Sim".
  const [trocaDaPlanilha, setTrocaDaPlanilha] = React.useState<FormData | null>(null);

  // Confirmação da troca de planilha — o FormData espera aqui até o "Sim".
  const [confirmacao, setConfirmacao] = React.useState<Confirmacao | null>(null);
  const troca = confirmacao?.planilha ?? null;
  const formPendente = React.useRef<FormData | null>(null);

  // O par serviço × categoria que o orçamento JÁ tinha fica como está
  // (decisão do Tiago, 14/09/2026): os orçamentos antigos com serviço Fee e
  // categoria nacional não são forçados a trocar só porque alguém abriu o
  // editor. A trava vale para orçamento novo e para quem muda o serviço.
  const parOriginal =
    isEdit &&
    servicoId === orcamento!.servico_id &&
    categoriaId === orcamento!.categoria_id;

  // O par original só destrava quando é um par antigo (serviço Fee com
  // categoria nacional). Se o orçamento já está na categoria exclusiva do
  // serviço, a edição mostra a mesma trava da criação.
  const servicoEscolhido = servicos.find((s) => s.id === servicoId);
  const categoriaTravada =
    servicoTemCategoriaExclusiva(servicoEscolhido, categorias) &&
    (!parOriginal ||
      categorias.find((c) => c.id === categoriaId)?.servico_exclusivo_id ===
        servicoId);
  const opcoesDeCategoria = React.useMemo(() => {
    const permitidas = categoriasDoServico(servicoEscolhido, categorias);
    if (parOriginal && !permitidas.some((c) => c.id === categoriaId)) {
      const atual = categorias.find((c) => c.id === categoriaId);
      return atual ? [...permitidas, atual] : permitidas;
    }
    return permitidas;
  }, [servicoEscolhido, categorias, parOriginal, categoriaId]);
  // Categoria em breve (decisão 131): fica no fim da lista, travada. É o
  // que o nome dela no aviso abaixo do campo explica.
  const opcoesNaLista = React.useMemo(
    () =>
      [...opcoesDeCategoria].sort(
        (a, b) => Number(a.em_breve) - Number(b.em_breve),
      ),
    [opcoesDeCategoria],
  );
  const categoriasEmBreve = opcoesDeCategoria.filter((c) => c.em_breve);

  const categoriaEscolhida = categorias.find((c) => c.id === categoriaId);
  // Decisão 105: o serviço Interno só aceita custo F · Interno, com o
  // planejado igual ao orçado. Quem passa um orçamento já preenchido para
  // ele confirma a conversão das linhas.
  const ehInterno = servicoEscolhido?.investimento_interno === true;
  const eraInterno =
    isEdit &&
    servicos.find((s) => s.id === orcamento!.servico_id)?.investimento_interno ===
      true;
  // Decisão 287: o serviço Mídia (o da categoria exclusiva na planilha de
  // mídia) pede a escolha da planilha, e o modelo sai dela. Na edição, a
  // planilha que não muda fica com o modelo de hoje: o orçamento de Mídia
  // de antes da escolha, aprovado, segue nacional (decisão 300).
  const ehServicoDeMidia = opcoesDeCategoria.some((c) => c.modelo_planilha === "midia_off");
  const trocaAPlanilha = ehServicoDeMidia && planilha !== null && planilha !== planilhaDeHoje;
  const modeloEscolhido: CategoriaModeloPlanilha =
    ehServicoDeMidia && planilha
      ? isEdit && !trocaAPlanilha && modeloPlanilhaAtual
        ? modeloPlanilhaAtual
        : modeloEfetivoDaPlanilha(planilha, null)
      : (categoriaEscolhida?.modelo_planilha ??
        (parOriginal ? (modeloPlanilhaAtual ?? "nacional") : "nacional"));
  const ehMensal = modeloEscolhido === "mensal";
  // Mídia Off (decisão 147): o período é a campanha inteira, e é dele que
  // os meses da planilha nascem.
  const ehMidiaOff = modeloEscolhido === "midia_off";

  // Fee e Always On: o fim vem no último dia do trimestre do início, para o
  // orçamento nascer com os meses seguintes — os GPs esqueciam deles
  // (Tiago, 27/10/2026). Só quando o fim está vazio ou em outro trimestre:
  // o fim que o GP encurtou fica. Corre ao mudar o início ou o modelo, não
  // ao mudar o fim, para não desfazer o que ele digita ali.
  const fimRef = React.useRef(fim);
  fimRef.current = fim;
  React.useEffect(() => {
    if (!ehMensal || !dataIsoValida(inicio)) return;
    const atual = fimRef.current;
    if (dataIsoValida(atual) && atual >= inicio && mesmoTrimestre(inicio, atual)) return;
    setFim(fimDoTrimestre(inicio));
  }, [ehMensal, inicio]);

  function handleServico(novo: string) {
    setServicoId(novo);
    // Voltou ao serviço original: a categoria original volta junto.
    if (isEdit && novo === orcamento!.servico_id) {
      setCategoriaId(orcamento!.categoria_id ?? "");
      return;
    }
    const servicoNovo = servicos.find((s) => s.id === novo);
    const permitidas = categoriasDoServico(servicoNovo, categorias);
    if (servicoTemCategoriaExclusiva(servicoNovo, categorias)) {
      // Serviço com categoria própria: com uma só, ela entra sozinha e o
      // campo trava. (Com mais de uma, o Select mostra só as dele.)
      setCategoriaId(permitidas.length === 1 ? permitidas[0].id : "");
      return;
    }
    if (!permitidas.some((c) => c.id === categoriaId)) setCategoriaId("");
  }

  /** Realce do campo com erro. Os Selects não usam `required`: o Radix
   *  monta um <select> nativo escondido e o navegador barraria o envio
   *  com tooltip em inglês, antes das mensagens do Zod chegarem à tela. */
  const erroClasses = (name: string) =>
    fieldErrors[name]?.length
      ? "border-california-red ring-2 ring-california-red/15"
      : "";

  function enviar(formData: FormData) {
    startTransition(async () => {
      // Criar redireciona no SERVIDOR e o cliente recebe `undefined`; só
      // editar volta um resultado. Testar `res.ok` direto quebra a tela.
      const res: ActionResult | void = isEdit
        ? await atualizarOrcamento(projetoId, orcamento!.id, formData)
        : await criarOrcamento(projetoId, formData);

      if (res && !res.ok) {
        setError(res.message);
        if (res.fieldErrors) setFieldErrors(res.fieldErrors);
        return;
      }
      if (isEdit) {
        router.refresh();
        onSuccess?.();
      }
    });
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    const formData = new FormData(e.currentTarget);
    formData.set("categoria_id", categoriaId);
    formData.set("servico_id", servicoId);
    formData.set("cliente_id", clienteId);
    formData.set("produto_id", marcaId);
    formData.set("regional_id", regionalId);
    formData.set("cidade_id", cidade?.id ?? "");
    formData.set("gp_responsavel_id", gpId);
    formData.set("produtor_id", produtorId);
    if (ehServicoDeMidia) {
      if (!planilha) {
        setError("Verifique os campos destacados.");
        setFieldErrors({ planilha: ["Escolha a planilha."] });
        return;
      }
      formData.set("planilha", planilha);
    }

    // Fee e Always On: o período é obrigatório e cabe num trimestre, porque
    // é dele que os meses nascem (decisão 078). O servidor confere de novo.
    if (ehMensal) {
      const erroPeriodo = erroDoPeriodoMensal(
        formData.get("data_inicio_prevista")?.toString() || null,
        formData.get("data_fim_prevista")?.toString() || null,
      );
      if (erroPeriodo) {
        setError("Verifique os campos destacados.");
        setFieldErrors({ data_fim_prevista: [erroPeriodo] });
        return;
      }
    }
    if (ehMidiaOff) {
      const erroPeriodo = erroDoPeriodoDaCampanha(
        formData.get("data_inicio_prevista")?.toString() || null,
        formData.get("data_fim_prevista")?.toString() || null,
      );
      if (erroPeriodo) {
        setError("Verifique os campos destacados.");
        setFieldErrors({ data_fim_prevista: [erroPeriodo] });
        return;
      }
    }
    // A planilha de Mídia Off não se converte na de outra categoria, nem o
    // contrário (decisão 147). O servidor recusa do mesmo jeito.
    if (
      isEdit &&
      categoriaEscolhida &&
      !ehServicoDeMidia &&
      (modeloPlanilhaAtual === "midia_off") !== ehMidiaOff
    ) {
      const msg =
        modeloPlanilhaAtual === "midia_off"
          ? "A planilha de Mídia Off não se converte na de outra categoria. Para mudar, crie um orçamento novo."
          : "A planilha de Mídia Off não recebe as linhas de outra categoria. Crie um orçamento novo de Mídia Off.";
      setError(msg);
      setFieldErrors({ categoria_id: [msg] });
      return;
    }

    // Modo rascunho: a mesma validação, sem ida ao servidor. O que sai
    // daqui entra na lista do editor e só vira registro no salvamento.
    if (onRascunho) {
      const parsed = orcamentoSchema.safeParse({
        codigo: "",
        nome: formData.get("nome")?.toString() ?? "",
        categoria_id: formData.get("categoria_id")?.toString() ?? "",
        servico_id: servicoId,
        cliente_id: clienteId,
        produto_id: marcaId,
        descritivo: descritivo,
        regional_id: regionalId,
        cidade_id: cidade?.id ?? "",
        gp_responsavel_id: gpId,
        produtor_id: produtorId,
        data_inicio_prevista:
          formData.get("data_inicio_prevista")?.toString() ?? "",
        data_fim_prevista: formData.get("data_fim_prevista")?.toString() ?? "",
      });
      if (!parsed.success) {
        setError("Verifique os campos destacados.");
        setFieldErrors(parsed.error.flatten().fieldErrors);
        return;
      }
      const { codigo: _semCodigo, ...dados } = parsed.data;
      const retorno = onRascunho({
        ...dados,
        cidade_nome: cidade?.nome ?? "",
        planilha_midia: ehServicoDeMidia ? planilha : null,
      });
      if (retorno) {
        startTransition(async () => {
          const res = await retorno;
          if (res && res.ok === false) {
            setError(res.message);
            setFieldErrors(res.fieldErrors ?? {});
          }
        });
      }
      return;
    }

    // Trocar de/para Fee ou Always On muda a estrutura da planilha — pede
    // confirmação antes de gravar (decisão do Tiago, 14/09/2026). Passar
    // para o Interno converte as linhas (decisão 105) — também pede, e as
    // duas perguntas viram uma só quando acontecem juntas.
    // A troca da planilha da Mídia (decisão 300: a tradicional é mensal)
    // tem a pergunta dela, logo abaixo: apaga os itens e refaz os meses.
    if (isEdit && categoriaEscolhida && !trocaAPlanilha) {
      const eraMensal = modeloPlanilhaAtual === "mensal";
      const planilha: TrocaDePlanilha =
        eraMensal === ehMensal
          ? null
          : ehMensal
            ? "entra_no_mensal"
            : "sai_do_mensal";
      const entraNoInterno = ehInterno && !eraInterno;
      if (planilha || entraNoInterno) {
        if (planilha) formData.set("confirmar_troca_modelo", "1");
        if (entraNoInterno) formData.set("confirmar_entrada_interno", "1");
        formPendente.current = formData;
        setConfirmacao({ planilha, entraNoInterno });
        return;
      }
    }

    // Decisão 287: trocar a planilha de mídia ↔ tradicional apaga os itens
    // de todas as versões. Só pergunta quando há itens; vazia, troca direto.
    if (isEdit && ehServicoDeMidia && planilha !== planilhaDeHoje && itensNaPlanilha > 0) {
      formData.set("confirmar_troca_planilha", "1");
      setTrocaDaPlanilha(formData);
      return;
    }

    enviar(formData);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Nome do Job" name="nome" required errors={fieldErrors}>
          <Input
            name="nome"
            defaultValue={orcamento?.nome ?? ""}
            required
            autoFocus
            placeholder="Ex.: Bebedouros SP"
          />
        </Field>

        {/* Projeto — pré-preenchido e travado. Quem chegou aqui veio de
            dentro do projeto; repetir a escolha só abriria espaço para
            criar o orçamento no lugar errado. Mesmo cinza dos campos
            travados do envio para abertura. Vale para a edição também: ali
            ele ocupa o lugar do campo "Código", que saiu em 29/09/2026 — o
            código do orçamento é só da base de dados e confundia a
            produção. */}
        {projetoNome && (
          <Field label="Projeto" name="projeto_id" errors={fieldErrors}>
            <div className="flex h-10 items-center justify-between gap-2 rounded-md border border-border bg-muted/50 px-3 text-sm font-medium text-muted-foreground">
              <span className="truncate">{projetoNome}</span>
              <Lock className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
            </div>
            <p className="text-xs text-muted-foreground">
              Pré-preenchido pelo projeto de origem. Não editável.
            </p>
          </Field>
        )}

        {/* Cliente e Marca do orçamento (decisão 215): saíram do projeto, e
            o job herda os dois. O "+" da Marca abre o mesmo pop-up do
            projeto. */}
        <Field label="Cliente" name="cliente_id" required errors={fieldErrors}>
          <CampoCliente
            value={clienteId || null}
            onChange={(v) => trocarCliente(v ?? "")}
            clientes={clientesLocais}
            onCadastroMudou={absorverCadastro}
            podeCadastrar={podeCadastrarCliente}
            podeEditar={podeEditarCliente}
            className={erroClasses("cliente_id")}
            abrirMarcas={abrirMarcas}
            onAbrirMarcasResolvido={() => setAbrirMarcas(false)}
            onMarcaCriada={absorverMarca}
          />
          <p className="text-xs text-muted-foreground">
            {veioDaSugestao
              ? `Como no último orçamento do projeto (${sugestao!.orcamentoNome}).`
              : siglaDoCliente
                ? `O código do job leva a sigla ${siglaDoCliente}.`
                : "O job herda o cliente deste orçamento."}
          </p>
        </Field>

        <Field label="Marca" name="produto_id" required errors={fieldErrors}>
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <Combobox
                items={marcasDoCliente.map((m) => ({
                  value: m.id,
                  label: m.nome,
                  descricao: m.padrao ? `${m.codigo} · marca geral do cliente` : m.codigo,
                }))}
                value={marcaId || null}
                onChange={(v) => setMarcaId(v ?? "")}
                disabled={!clienteId}
                placeholder={clienteId ? "Selecione a marca" : "Selecione o cliente primeiro"}
                buscaPlaceholder="Buscar marca..."
                className={`${COMBOBOX_COMO_SELECT} h-10 ${erroClasses("produto_id")}`}
              />
            </div>
            {clienteId && podeCadastrarCliente && (
              <button
                type="button"
                onClick={() => setAbrirMarcas(true)}
                title="Cadastrar marca deste cliente"
                aria-label="Cadastrar marca deste cliente"
                className="inline-flex h-10 w-10 flex-none items-center justify-center rounded-lg border border-border bg-white text-california-red transition-colors hover:border-california-red/40 hover:bg-california-red/[0.06]"
              >
                <Plus className="h-[17px] w-[17px]" />
              </button>
            )}
          </div>
        </Field>

        {/* Serviço vem imediatamente antes de Categoria, os dois na mesma
            linha. Desceu do projeto em 02/09/2026: descreve o trabalho
            deste job, não a iniciativa inteira do cliente. A lista é a de
            escopo `projeto`, diferente da Categoria ao lado. */}
        <Field label="Serviço" name="servico_id" required errors={fieldErrors}>
          <Select value={servicoId} onValueChange={handleServico}>
            <SelectTrigger className={erroClasses("servico_id")}>
              <SelectValue placeholder="Selecione um serviço" />
            </SelectTrigger>
            <SelectContent>
              {servicos.map((sv) => (
                <SelectItem key={sv.id} value={sv.id}>
                  {sv.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {ehInterno && (
            <p className="text-xs text-muted-foreground">
              Investimento da California: todo custo é F · Interno, o
              planejado é igual ao orçado e não há faturamento.
            </p>
          )}
        </Field>

        <Field label="Categoria" name="categoria_id" required errors={fieldErrors}>
          {categoriaTravada && opcoesDeCategoria.length === 1 ? (
            // Serviço com categoria própria (Fee, Always On): o campo é o
            // travado cinza do Projeto, e não um Select de uma opção só —
            // aprovado no design em 14/09/2026.
            <>
              <div className="flex h-10 items-center justify-between gap-2 rounded-md border border-border bg-muted/50 px-3 text-sm font-medium text-muted-foreground">
                <span className="truncate">{opcoesDeCategoria[0].nome}</span>
                <Lock className="h-3.5 w-3.5 flex-none" aria-hidden="true" />
              </div>
              <p className="text-xs text-muted-foreground">
                Definida pelo serviço. {servicoEscolhido?.nome ?? "Este serviço"} usa
                a categoria {opcoesDeCategoria[0].nome}
                {opcoesDeCategoria[0].modelo_planilha === "mensal"
                  ? " e a planilha mensal."
                  : "."}
              </p>
            </>
          ) : (
            // `key` por serviço: Mídia e Ativação têm listas que não se
            // cruzam. Sem remontar, voltar de Ativação para Mídia no editar
            // trocava os itens e o valor no mesmo render, e o Radix zerava
            // a categoria (visto no protótipo da decisão 131).
            <Select key={servicoId} value={categoriaId} onValueChange={setCategoriaId}>
              <SelectTrigger className={erroClasses("categoria_id")}>
                <SelectValue placeholder="Selecione a categoria" />
              </SelectTrigger>
              <SelectContent>
                {opcoesNaLista.map((c) => (
                  <SelectItem
                    key={c.id}
                    value={c.id}
                    disabled={c.em_breve}
                    className={
                      c.em_breve
                        ? "text-muted-foreground/80 data-[disabled]:opacity-100"
                        : undefined
                    }
                  >
                    {c.nome}
                    {c.em_breve && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-px align-[1px] text-[10.5px] font-semibold text-muted-foreground">
                        <Lock className="h-2.5 w-2.5" aria-hidden="true" />
                        Em breve
                      </span>
                    )}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          {categoriasEmBreve.length > 0 && (
            <p className="text-xs text-muted-foreground">
              {categoriasEmBreve.map((c) => c.nome).join(" e ")} ainda não pode
              ser escolhida: a planilha própria está em construção.
            </p>
          )}
        </Field>

        {/* Decisão 287: no serviço Mídia, a planilha — a de mídia ou a
            tradicional —, num seletor como os outros campos, numa linha
            própria logo depois de Serviço e Categoria. Na edição ela troca
            (com itens, o salvar pede confirmação: eles são apagados) até a
            versão ser aprovada. */}
        {ehServicoDeMidia && (
          <div className="grid gap-4 md:col-span-2 md:grid-cols-2">
            <Field label="Planilha" name="planilha" required errors={fieldErrors}>
              <Select
                value={planilha ?? ""}
                onValueChange={(v) => setPlanilha(v as PlanilhaDaMidia)}
                disabled={planilhaTravada}
              >
                <SelectTrigger className={erroClasses("planilha")}>
                  <SelectValue placeholder="Selecione a planilha" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="midia">Planilha de mídia</SelectItem>
                  <SelectItem value="tradicional">Planilha tradicional</SelectItem>
                </SelectContent>
              </Select>
              {planilhaTravada && (
                <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  Com versão aprovada, a planilha não muda.
                </p>
              )}
            </Field>
          </div>
        )}

        <Field label="Regional" name="regional_id" required errors={fieldErrors}>
          <Select
            value={regionalId}
            onValueChange={setRegionalId}
            disabled={regionaisDoProjeto.length === 0}
          >
            <SelectTrigger className={erroClasses("regional_id")}>
              <SelectValue
                placeholder={
                  regionaisDoProjeto.length === 0
                    ? "Projeto sem regional cadastrada"
                    : "Selecione a regional"
                }
              />
            </SelectTrigger>
            <SelectContent>
              {regionaisDoProjeto.map((r) => (
                <SelectItem key={r.id} value={r.id}>
                  {r.nome}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {regionaisDoProjeto.length === 0 && (
            <p className="text-xs text-muted-foreground">
              As opções vêm das regionais do projeto. Edite o projeto para
              cadastrar ao menos uma.
            </p>
          )}
        </Field>

        <Field label="Cidade" name="cidade_id" required errors={fieldErrors}>
          <CidadeCombobox
            value={cidade}
            onChange={setCidade}
            iniciais={cidadesIniciais}
            erro={Boolean(fieldErrors["cidade_id"]?.length)}
          />
        </Field>

        <Field
          label="GP Responsável"
          name="gp_responsavel_id"
          required
          errors={fieldErrors}
        >
          {/* Combobox, não Select: digitar acha o nome, como no campo de
              cliente do projeto (13/10/2026). */}
          <Combobox
            id="gp_responsavel_id"
            items={itensDeGp(gps)}
            value={gpId || null}
            onChange={(v) => setGpId(v ?? "")}
            placeholder="Selecione o GP responsável"
            buscaPlaceholder="Escreva o nome"
            larguraLista={LARGURA_LISTA_DE_PESSOAS}
            className={`${COMBOBOX_COMO_SELECT} ${erroClasses("gp_responsavel_id")}`}
          />
          {gpDeFora(gps, gpId) && (
            <p className="text-xs text-muted-foreground">
              {gpDeFora(gps, gpId)!.nome} passa a ser GP Responsável do
              projeto ao salvar.
            </p>
          )}
        </Field>

        <Field
          label="Produtor Responsável"
          name="produtor_id"
          required
          errors={fieldErrors}
        >
          <Combobox
            id="produtor_id"
            items={produtores.map((r) => ({ value: r.id, label: r.nome }))}
            value={produtorId || null}
            onChange={(v) => setProdutorId(v ?? "")}
            placeholder="Selecione o produtor responsável"
            buscaPlaceholder="Escreva o nome"
            larguraLista={LARGURA_LISTA_DE_PESSOAS}
            alinharLista="end"
            className={`${COMBOBOX_COMO_SELECT} ${erroClasses("produtor_id")}`}
          />
        </Field>

        <Field
          label="Início previsto"
          name="data_inicio_prevista"
          required={ehMensal || ehMidiaOff}
          errors={fieldErrors}
        >
          <DatePicker
            name="data_inicio_prevista"
            defaultValue={orcamento?.data_inicio_prevista ?? ""}
            placeholder="Selecione a data"
            onDateChange={(d) => setInicio(d ? format(d, "yyyy-MM-dd") : "")}
          />
        </Field>

        <Field
          label="Fim previsto"
          name="data_fim_prevista"
          required={ehMensal || ehMidiaOff}
          errors={fieldErrors}
        >
          <DatePicker
            name="data_fim_prevista"
            // Controlado: o fim muda sozinho com o início e com o × dos
            // meses do Fee e do Always On.
            value={fim}
            placeholder="Selecione a data"
            onDateChange={(d) => setFim(d ? format(d, "yyyy-MM-dd") : "")}
          />
        </Field>

        {ehMensal && <MesesDoPeriodo inicio={inicio} fim={fim} onFim={setFim} />}

        {ehMidiaOff && (
          <p className="-mt-2 text-xs text-muted-foreground md:col-span-2">
            O período é a campanha inteira: os meses da planilha nascem dele.
            {inicio && fim && !erroDoPeriodoDaCampanha(inicio, fim)
              ? " Os meses podem ser editados depois, na planilha."
              : ""}
          </p>
        )}

        {/* Descritivo — última linha, largura inteira. Escrito aqui, no
            calor da negociação, ele PRÉ-PREENCHE o Descritivo do envio
            para abertura (`jobs.observacoes`), que hoje só nascia no fim
            da linha, quando quem escreve já perdeu o contexto. Lá segue
            editável: isto é ponto de partida, não valor travado. */}
        <div className="md:col-span-2">
          <Field
            label="Descritivo"
            name="descritivo"
            errors={fieldErrors}
            apoio={
              descritivo.length > 0
                ? `${descritivo.length} / ${OBSERVACOES_MAX}`
                : "Opcional · adianta o descritivo do envio para abertura"
            }
          >
            <Textarea
              name="descritivo"
              value={descritivo}
              onChange={(e) => setDescritivo(e.target.value)}
              maxLength={OBSERVACOES_MAX}
              rows={3}
              className="min-h-[84px] resize-y leading-relaxed"
              placeholder="Contexto para quem abre o job: condições comerciais, dependências, o que combinamos com o cliente..."
            />
          </Field>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-california-red/20 bg-california-red/5 px-4 py-3 text-sm text-california-red">
          <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="flex items-center justify-end gap-3 pt-2 border-t border-border">
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center rounded-lg border border-border bg-white px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-accent transition-colors"
          >
            Cancelar
          </button>
        ) : (
          <Link
            href={isEdit ? `/orcamentos/${projetoId}/${orcamento!.id}` : `/orcamentos/${projetoId}`}
            className="inline-flex items-center rounded-lg border border-border bg-white px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-accent transition-colors"
          >
            Cancelar
          </Link>
        )}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex items-center gap-2 rounded-lg bg-california-red px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-california-red-hover hover:shadow-brand transition-all disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {pending ? (
            <>
              <span className="h-4 w-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
              Salvando...
            </>
          ) : (
            <>
              <Save className="h-4 w-4" />
              {rotuloSubmit ?? (isEdit ? "Salvar alterações" : "Criar orçamento")}
            </>
          )}
        </button>
      </div>

      <ConfirmDialog
        open={confirmacao !== null}
        onOpenChange={(aberto) => {
          if (!aberto) {
            setConfirmacao(null);
            formPendente.current = null;
          }
        }}
        title={
          troca === "sai_do_mensal"
            ? "Tem certeza que quer trocar a planilha?"
            : troca === "entra_no_mensal"
              ? "Tem certeza que quer passar para a planilha mensal?"
              : `Tem certeza que quer passar para o serviço ${servicoEscolhido?.nome ?? "Interno"}?`
        }
        description={
          <>
            {troca === "sai_do_mensal" ? (
              // Decisão 128: os meses se juntam; até 29/09/2026 só o
              // primeiro ficava e os outros eram apagados.
              <>
                A categoria {categoriaEscolhida?.nome} não usa a planilha
                mensal. <strong>Os meses se juntam numa planilha só</strong>:
                os grupos e itens de todos eles passam a valer para o
                orçamento inteiro, em todas as versões, e nada é apagado.
                Grupos com o mesmo nome em meses diferentes ganham o nome do
                mês.
              </>
            ) : troca === "entra_no_mensal" ? (
              <>
                Com a categoria {categoriaEscolhida?.nome}, o orçamento passa a
                ser dividido nos meses do período. Os grupos e itens que já
                existem vão para o primeiro mês, em todas as versões.
              </>
            ) : null}
            {confirmacao?.entraNoInterno && (
              <>
                {troca ? " " : null}
                No serviço {servicoEscolhido?.nome ?? "Interno"}, todo custo é
                F · Interno e o planejado é igual ao orçado.{" "}
                <strong>
                  As linhas que já existem, em todas as versões, passam a ser
                  F · Interno, com o planejado igual ao orçado
                </strong>
                , e o BV em negociação delas é cancelado.
              </>
            )}
          </>
        }
        confirmLabel="Sim, trocar"
        pending={pending}
        onConfirm={() => {
          const dados = formPendente.current;
          setConfirmacao(null);
          formPendente.current = null;
          if (dados) enviar(dados);
        }}
      />

      {/* Decisão 287: a troca da planilha de um orçamento com itens. */}
      <ConfirmDialog
        open={trocaDaPlanilha !== null}
        onOpenChange={(aberto) => {
          if (!aberto) setTrocaDaPlanilha(null);
        }}
        variant="destructive"
        title="Trocar a planilha?"
        description={
          <>
            A planilha {planilhaDeHoje === "midia" ? "de mídia" : "tradicional"} tem{" "}
            <strong>
              {itensNaPlanilha} {itensNaPlanilha === 1 ? "item" : "itens"}
            </strong>
            . Ao trocar, <strong>todos são apagados</strong>, em todas as versões. Não dá para desfazer.
          </>
        }
        confirmLabel="Sim, trocar e apagar os itens"
        pending={pending}
        onConfirm={() => {
          const dados = trocaDaPlanilha;
          setTrocaDaPlanilha(null);
          if (dados) enviar(dados);
        }}
      />
    </form>
  );
}

function Field({
  label,
  name,
  required,
  errors,
  apoio,
  children,
}: {
  label: string;
  name: string;
  required?: boolean;
  errors: Record<string, string[]>;
  /** Texto de apoio à direita do rótulo — contador ou "Opcional". */
  apoio?: string;
  children: React.ReactNode;
}) {
  const fieldErrors = errors[name];
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={name}>
          {label}
          {required && <span className="text-california-red ml-1">*</span>}
        </Label>
        {apoio && (
          <span className="text-[11px] text-muted-foreground">{apoio}</span>
        )}
      </div>
      {children}
      {fieldErrors?.map((msg, i) => (
        <p key={i} className="text-xs text-california-red">{msg}</p>
      ))}
    </div>
  );
}
