"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Loader2,
  AlertTriangle,
  Search,
  User,
  ArrowLeft,
  Calendar,
  ArrowRight,
  Receipt,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  lancarRetroativo,
  listarVinculosParaRetroativo,
  listarCompetenciasParaRetroativo,
  type VinculoParaRetroativo,
} from "@/lib/actions/beneficios/retroativos";

type VinculoPreview = VinculoParaRetroativo;
type CompetenciaAberta = { ano: number; mes: number };

const NOMES_MES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

const formatarBrl = (n: number) =>
  n.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
  });

function labelComp(c: CompetenciaAberta): string {
  return `${NOMES_MES[c.mes - 1]}/${c.ano}`;
}

function normalizar(s: string): string {
  return s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function BotaoLancarRetroativo(props: {
  colaboradores: Array<{ id: string; nome: string }>;
}) {
  const [aberto, setAberto] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(true)}
        className="inline-flex items-center gap-1.5 rounded-md bg-california-red px-3 py-1.5 text-sm font-medium text-white hover:bg-california-red/90"
      >
        <Plus className="h-4 w-4" />
        Lançar retroativo
      </button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="max-w-xl p-0 gap-0 overflow-hidden">
          <FluxoLancar
            colaboradores={props.colaboradores}
            onFechar={() => setAberto(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function FluxoLancar(props: {
  colaboradores: Array<{ id: string; nome: string }>;
  onFechar: () => void;
}) {
  const [colabEscolhido, setColabEscolhido] = useState<{
    id: string;
    nome: string;
  } | null>(
    props.colaboradores.length === 1 ? props.colaboradores[0] : null,
  );

  if (!colabEscolhido) {
    return (
      <PassoEscolherColab
        colaboradores={props.colaboradores}
        onEscolher={setColabEscolhido}
        onFechar={props.onFechar}
      />
    );
  }

  return (
    <PassoDetalhes
      colaborador={colabEscolhido}
      onVoltar={
        props.colaboradores.length > 1 ? () => setColabEscolhido(null) : undefined
      }
      onFechar={props.onFechar}
    />
  );
}

/* ============================================================================
 * PASSO 1: escolher colaborador (busca)
 * ========================================================================== */
function PassoEscolherColab(props: {
  colaboradores: Array<{ id: string; nome: string }>;
  onEscolher: (c: { id: string; nome: string }) => void;
  onFechar: () => void;
}) {
  const [busca, setBusca] = useState("");

  const filtrados = useMemo(() => {
    if (!busca.trim()) return props.colaboradores.slice(0, 50);
    const q = normalizar(busca);
    return props.colaboradores
      .filter((c) => normalizar(c.nome).includes(q))
      .slice(0, 50);
  }, [busca, props.colaboradores]);

  return (
    <>
      <DialogHeader className="px-6 pt-6 pb-4 border-b border-border">
        <DialogTitle>Lançar retroativo</DialogTitle>
        <DialogDescription>
          Comece escolhendo o colaborador que receberá o desconto retroativo.
        </DialogDescription>
      </DialogHeader>

      <div className="p-6 space-y-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            autoFocus
            placeholder="Buscar por nome..."
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="w-full rounded-md border border-border bg-background pl-9 pr-3 py-2 text-sm"
          />
        </div>

        <div className="max-h-80 overflow-y-auto rounded-md border border-border divide-y divide-border">
          {filtrados.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nenhum colaborador encontrado.
            </div>
          ) : (
            filtrados.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => props.onEscolher(c)}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-california-red/5 focus:bg-california-red/5 focus:outline-none"
              >
                <User className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                <span className="truncate font-medium text-foreground">
                  {c.nome}
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      <div className="flex justify-end border-t border-border bg-muted/20 px-6 py-3">
        <button
          type="button"
          onClick={props.onFechar}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
        >
          Cancelar
        </button>
      </div>
    </>
  );
}

/* ============================================================================
 * PASSO 2: detalhes do retro (vínculo, origem, cobrança, valor, motivo)
 * ========================================================================== */
function PassoDetalhes(props: {
  colaborador: { id: string; nome: string };
  onVoltar?: () => void;
  onFechar: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [vinculos, setVinculos] = useState<VinculoPreview[]>([]);
  const [vinculoId, setVinculoId] = useState<string>("");
  const [carregandoVinculos, setCarregandoVinculos] = useState(true);

  const [competenciasAbertas, setCompetenciasAbertas] = useState<CompetenciaAberta[]>([]);
  const [carregandoComps, setCarregandoComps] = useState(true);

  const hoje = new Date();
  const [origemAno, setOrigemAno] = useState<number>(hoje.getFullYear());
  const [origemMes, setOrigemMes] = useState<number>(hoje.getMonth() + 1);
  const [cobrancaIdx, setCobrancaIdx] = useState<string>("");
  const [valor, setValor] = useState<string>("");
  const [motivo, setMotivo] = useState<string>("");

  useEffect(() => {
    let cancelado = false;
    Promise.all([
      listarVinculosParaRetroativo(props.colaborador.id),
      listarCompetenciasParaRetroativo(props.colaborador.id),
    ]).then(([v, c]) => {
      if (cancelado) return;
      setVinculos(v);
      setCompetenciasAbertas(c);
      setCarregandoVinculos(false);
      setCarregandoComps(false);
      // Default: 1 vínculo = pré-seleciona
      if (v.length === 1) setVinculoId(v[0].id);
      // Default: 1 competência = pré-seleciona
      if (c.length === 1) setCobrancaIdx("0");
    });
    return () => {
      cancelado = true;
    };
  }, [props.colaborador.id]);

  const vinculoSelecionado = vinculos.find((v) => v.id === vinculoId);
  const cobrancaSelecionada =
    cobrancaIdx !== "" ? competenciasAbertas[Number(cobrancaIdx)] : undefined;

  const semFolhaAberta = !carregandoComps && competenciasAbertas.length === 0;
  const vinculo100CLT =
    vinculoSelecionado?.desconto_titular_em === "clt" &&
    vinculoSelecionado?.desconto_deps_em === "clt";

  const valorNum = Number(valor.replace(",", ".")) || 0;

  const podeSalvar =
    !!vinculoId &&
    !!cobrancaSelecionada &&
    valorNum > 0 &&
    !!motivo.trim() &&
    !isPending;

  function submeter() {
    if (!cobrancaSelecionada || !vinculoSelecionado) return;
    setErro(null);
    startTransition(async () => {
      const res = await lancarRetroativo({
        colaboradorId: props.colaborador.id,
        colaboradorBeneficioId: vinculoId,
        competenciaOrigemAno: origemAno,
        competenciaOrigemMes: origemMes,
        competenciaCobrancaAno: cobrancaSelecionada.ano,
        competenciaCobrancaMes: cobrancaSelecionada.mes,
        valor: valorNum,
        motivo: motivo.trim(),
      });
      if (!res.ok) {
        setErro(res.message);
        return;
      }
      router.refresh();
      props.onFechar();
    });
  }

  const anosOrigemOpcoes = [
    hoje.getFullYear(),
    hoje.getFullYear() - 1,
    hoje.getFullYear() - 2,
  ];

  return (
    <>
      <DialogHeader className="px-6 pt-6 pb-4 border-b border-border">
        <div className="flex items-center gap-3">
          {props.onVoltar && (
            <button
              type="button"
              onClick={props.onVoltar}
              className="flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              aria-label="Voltar"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
          )}
          <div className="flex-1 min-w-0">
            <DialogTitle>Lançar retroativo</DialogTitle>
            <DialogDescription className="flex items-center gap-1.5 mt-0.5">
              <User className="h-3.5 w-3.5" />
              <span className="font-medium text-foreground truncate">
                {props.colaborador.nome}
              </span>
            </DialogDescription>
          </div>
        </div>
      </DialogHeader>

      <div className="p-6 space-y-5">
        {carregandoVinculos ? (
          <div className="flex items-center justify-center py-8 text-sm text-muted-foreground">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Carregando vínculos...
          </div>
        ) : vinculos.length === 0 ? (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
            <div>
              Este colaborador não tem nenhum vínculo de benefício. Não há o que
              cobrar retroativamente.
            </div>
          </div>
        ) : (
          <>
            {/* Vínculo */}
            <Campo label="Vínculo de benefício">
              <Select value={vinculoId} onValueChange={setVinculoId}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o vínculo" />
                </SelectTrigger>
                <SelectContent>
                  {vinculos.map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {v.operadora}
                      {v.beneficio_nome !== v.operadora ? ` · ${v.beneficio_nome}` : ""}
                      {v.data_fim ? ` (encerrado em ${v.data_fim})` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Campo>

            {/* Mês/ano origem */}
            <Campo label="Referente a qual mês?" descricao="A competência que a operadora está cobrando agora.">
              <div className="grid grid-cols-2 gap-3">
                <Select value={String(origemMes)} onValueChange={(v) => setOrigemMes(Number(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {NOMES_MES.map((n, i) => (
                      <SelectItem key={i + 1} value={String(i + 1)}>
                        {n}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={String(origemAno)} onValueChange={(v) => setOrigemAno(Number(v))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {anosOrigemOpcoes.map((a) => (
                      <SelectItem key={a} value={String(a)}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </Campo>

            {/* Competência de cobrança */}
            <Campo
              label="Onde descontar?"
              descricao="Folha PJ aberta onde o retro vai aparecer."
            >
              {semFolhaAberta ? (
                <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  <div>
                    Nenhuma folha PJ aberta pra este colaborador. Abra a folha
                    da competência desejada em <strong>/rh/folhas</strong> e
                    volte.
                  </div>
                </div>
              ) : (
                <Select value={cobrancaIdx} onValueChange={setCobrancaIdx}>
                  <SelectTrigger disabled={carregandoComps}>
                    <SelectValue
                      placeholder={
                        carregandoComps ? "Carregando..." : "Selecione a folha"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {competenciasAbertas.map((c, i) => (
                      <SelectItem key={`${c.ano}-${c.mes}`} value={String(i)}>
                        {labelComp(c)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </Campo>

            {/* Valor */}
            <Campo label="Valor do retroativo">
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">
                  R$
                </span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={valor}
                  onChange={(e) =>
                    setValor(e.target.value.replace(/[^\d.,]/g, ""))
                  }
                  placeholder="0,00"
                  className="w-full rounded-md border border-border bg-background pl-9 pr-3 py-2 text-sm font-mono text-right"
                />
              </div>
            </Campo>

            {/* Motivo */}
            <Campo label="Motivo">
              <textarea
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={2}
                placeholder="Ex: Inclusão retroativa de dependente ref. ago/26"
                className="w-full resize-none rounded-md border border-border bg-background px-3 py-2 text-sm"
              />
            </Campo>

            {/* Preview destacado */}
            {valorNum > 0 && vinculoSelecionado && cobrancaSelecionada && (
              <PreviewResumo
                colaboradorNome={props.colaborador.nome}
                operadora={vinculoSelecionado.operadora}
                origem={{ ano: origemAno, mes: origemMes }}
                cobranca={cobrancaSelecionada}
                valor={valorNum}
                vinculo100CLT={vinculo100CLT}
              />
            )}

            {erro && (
              <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <div>{erro}</div>
              </div>
            )}
          </>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/20 px-6 py-3">
        <button
          type="button"
          onClick={props.onFechar}
          disabled={isPending}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm hover:bg-muted"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={!podeSalvar}
          onClick={submeter}
          className="inline-flex items-center gap-1.5 rounded-md bg-california-red px-4 py-1.5 text-sm font-medium text-white hover:bg-california-red/90 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Lançar retroativo
        </button>
      </div>
    </>
  );
}

/* ============================================================================
 * Helpers de layout
 * ========================================================================== */
function Campo(props: {
  label: string;
  descricao?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {props.label}
        </label>
        {props.descricao && (
          <span className="text-[11px] text-muted-foreground/80">
            {props.descricao}
          </span>
        )}
      </div>
      {props.children}
    </div>
  );
}

function PreviewResumo(props: {
  colaboradorNome: string;
  operadora: string;
  origem: CompetenciaAberta;
  cobranca: CompetenciaAberta;
  valor: number;
  vinculo100CLT: boolean;
}) {
  return (
    <div className="rounded-xl border border-california-red/20 bg-california-red/5 p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-california-red">
        <Receipt className="h-3.5 w-3.5" />
        Resumo
      </div>

      <div className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-x-2 gap-y-1.5 text-sm">
        <span className="text-xs text-muted-foreground">ref</span>
        <span className="font-medium">{labelComp(props.origem)}</span>
        <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
        <span className="font-medium">
          cobra em{" "}
          <span className="text-california-red">{labelComp(props.cobranca)}</span>
        </span>
      </div>

      <div className="flex items-baseline justify-between pt-2 border-t border-california-red/20">
        <span className="text-xs text-muted-foreground">
          Valor a descontar da folha PJ
        </span>
        <span className="font-mono text-xl font-bold text-foreground">
          {formatarBrl(props.valor)}
        </span>
      </div>

      <div className="text-[11px] text-muted-foreground">
        {props.operadora} · {props.colaboradorNome}
      </div>

      {props.vinculo100CLT && (
        <div className="flex items-start gap-1.5 rounded-md bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>
            Vínculo com desconto 100% na CLT. O retro <strong>não</strong> cai
            na folha PJ — encaminhe pra contabilidade.
          </span>
        </div>
      )}
    </div>
  );
}
