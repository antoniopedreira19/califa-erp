"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Loader2, AlertTriangle } from "lucide-react";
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

/** Normaliza string pra busca sem acento. */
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
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Lançar retroativo</DialogTitle>
            <DialogDescription>
              Cobra na folha PJ do colaborador um valor retroativo referente a
              uma competência de origem específica.
            </DialogDescription>
          </DialogHeader>
          <FormLancar
            colaboradores={props.colaboradores}
            onSucesso={() => setAberto(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

function FormLancar(props: {
  colaboradores: Array<{ id: string; nome: string }>;
  onSucesso: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [erro, setErro] = useState<string | null>(null);

  const [colaboradorId, setColaboradorId] = useState<string>("");
  const [buscaColab, setBuscaColab] = useState("");
  const [vinculos, setVinculos] = useState<VinculoPreview[]>([]);
  const [vinculoId, setVinculoId] = useState<string>("");
  const [carregandoVinculos, setCarregandoVinculos] = useState(false);

  const [competenciasAbertas, setCompetenciasAbertas] = useState<CompetenciaAberta[]>([]);
  const [carregandoComps, setCarregandoComps] = useState(false);

  const hoje = new Date();
  const [origemAno, setOrigemAno] = useState<number>(hoje.getFullYear());
  const [origemMes, setOrigemMes] = useState<number>(hoje.getMonth() + 1);
  const [cobrancaIdx, setCobrancaIdx] = useState<string>("");
  const [valor, setValor] = useState<string>("");
  const [motivo, setMotivo] = useState<string>("");

  const colabsFiltrados = useMemo(() => {
    if (!buscaColab.trim()) return props.colaboradores.slice(0, 30);
    const q = normalizar(buscaColab);
    return props.colaboradores
      .filter((c) => normalizar(c.nome).includes(q))
      .slice(0, 30);
  }, [buscaColab, props.colaboradores]);

  // Carrega vínculos + competências quando colab muda
  useEffect(() => {
    if (!colaboradorId) {
      setVinculos([]);
      setCompetenciasAbertas([]);
      return;
    }
    let cancelado = false;
    setCarregandoVinculos(true);
    setCarregandoComps(true);
    Promise.all([
      listarVinculosParaRetroativo(colaboradorId),
      listarCompetenciasParaRetroativo(colaboradorId),
    ]).then(([v, c]) => {
      if (cancelado) return;
      setVinculos(v);
      setCompetenciasAbertas(c);
      setCarregandoVinculos(false);
      setCarregandoComps(false);
      setVinculoId("");
      setCobrancaIdx("");
    });
    return () => {
      cancelado = true;
    };
  }, [colaboradorId]);

  const vinculoSelecionado = vinculos.find((v) => v.id === vinculoId);
  const cobrancaSelecionada =
    cobrancaIdx !== "" ? competenciasAbertas[Number(cobrancaIdx)] : undefined;

  const semFolhaAberta = !carregandoComps && competenciasAbertas.length === 0 && colaboradorId;
  const vinculo100CLT =
    vinculoSelecionado?.desconto_titular_em === "clt" &&
    vinculoSelecionado?.desconto_deps_em === "clt";

  const podeSalvar =
    !!colaboradorId &&
    !!vinculoId &&
    !!cobrancaSelecionada &&
    !!valor &&
    Number(valor.replace(",", ".")) > 0 &&
    !!motivo.trim() &&
    !isPending;

  function submeter() {
    if (!cobrancaSelecionada || !vinculoSelecionado) return;
    setErro(null);
    const valorNum = Number(valor.replace(",", "."));
    startTransition(async () => {
      const res = await lancarRetroativo({
        colaboradorId,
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
      props.onSucesso();
    });
  }

  const anosOrigemOpcoes = [hoje.getFullYear(), hoje.getFullYear() - 1, hoje.getFullYear() - 2];

  return (
    <div className="space-y-4">
      {/* Colaborador */}
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-muted-foreground">Colaborador</label>
        <input
          type="text"
          placeholder="Buscar..."
          value={buscaColab}
          onChange={(e) => setBuscaColab(e.target.value)}
          className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm"
        />
        <div className="max-h-32 overflow-y-auto rounded-md border border-border bg-muted/20 text-sm">
          {colabsFiltrados.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setColaboradorId(c.id)}
              className={`block w-full px-3 py-1.5 text-left hover:bg-muted ${
                c.id === colaboradorId ? "bg-california-red/10 font-medium" : ""
              }`}
            >
              {c.nome}
            </button>
          ))}
          {colabsFiltrados.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">Nenhum resultado.</div>
          )}
        </div>
      </div>

      {/* Vínculo */}
      {colaboradorId && (
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Vínculo</label>
          <Select value={vinculoId} onValueChange={setVinculoId}>
            <SelectTrigger disabled={carregandoVinculos}>
              <SelectValue placeholder={carregandoVinculos ? "Carregando..." : "Selecione o vínculo"} />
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
        </div>
      )}

      {/* Competência de origem */}
      {vinculoId && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Mês de origem</label>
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
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Ano de origem</label>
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
        </div>
      )}

      {/* Competência de cobrança */}
      {vinculoId && (
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-muted-foreground">Competência de cobrança</label>
          {semFolhaAberta ? (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <div>
                Nenhuma folha PJ aberta pra este colaborador. Vá em <strong>/rh/folhas</strong>,
                gere/abra a folha da competência desejada, e volte.
              </div>
            </div>
          ) : (
            <Select value={cobrancaIdx} onValueChange={setCobrancaIdx}>
              <SelectTrigger disabled={carregandoComps}>
                <SelectValue placeholder={carregandoComps ? "Carregando..." : "Selecione a competência"} />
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
        </div>
      )}

      {/* Valor + motivo */}
      {vinculoId && !semFolhaAberta && (
        <>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Valor (R$)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              placeholder="0,00"
              className="w-full rounded-md border border-border bg-background px-3 py-1.5 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground">Motivo</label>
            <textarea
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              rows={2}
              placeholder="Ex: Inclusão retroativa de dep ago/26"
              className="w-full resize-none rounded-md border border-border bg-background px-3 py-1.5 text-sm"
            />
          </div>
        </>
      )}

      {/* Preview */}
      {podeSalvar && vinculoSelecionado && cobrancaSelecionada && (
        <div className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
          Isso vai descontar{" "}
          <strong className="text-foreground">
            {formatarBrl(Number(valor.replace(",", ".")))}
          </strong>{" "}
          na folha PJ de{" "}
          <strong className="text-foreground">{labelComp(cobrancaSelecionada)}</strong>, em cima do
          vínculo <strong className="text-foreground">{vinculoSelecionado.operadora}</strong>.
          {vinculo100CLT && (
            <div className="mt-2 flex items-start gap-1.5 text-amber-700">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
              <span>
                Este vínculo tem desconto 100% na CLT. O retroativo <strong>não</strong> será
                cobrado automaticamente na folha PJ — encaminhe pra contabilidade.
              </span>
            </div>
          )}
        </div>
      )}

      {erro && (
        <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
          <div>{erro}</div>
        </div>
      )}

      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={props.onSucesso}
          disabled={isPending}
          className="rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted"
        >
          Cancelar
        </button>
        <button
          type="button"
          disabled={!podeSalvar}
          onClick={submeter}
          className="inline-flex items-center gap-1.5 rounded-md bg-california-red px-3 py-1.5 text-sm font-medium text-white hover:bg-california-red/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Lançar retroativo
        </button>
      </div>
    </div>
  );
}
