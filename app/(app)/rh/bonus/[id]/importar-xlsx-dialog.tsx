"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Upload, Loader2, AlertCircle, CheckCircle2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { parseBonusXlsx, type LinhaXlsx, type LinhaImportada, type LinhaRejeitada } from "@/lib/bonus/importador";
import { previewImportacaoBonus, importarBonusXlsxEmLote } from "./actions";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

type Estado = "upload" | "preview" | "sucesso";

const MOTIVO_LABEL: Record<LinhaRejeitada["motivo"], string> = {
  nao_encontrado: "Não encontrado no cadastro",
  nao_elegivel: "Não é PJ/MEI",
  duplicada: "Já está nesta folha",
  inativo: "Colaborador inativo",
  valor_invalido: "Multiplicador/valor inválido",
};

interface Props {
  folhaId: string;
}

export function ImportarXlsxDialog({ folhaId }: Props) {
  const router = useRouter();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [open, setOpen] = React.useState(false);
  const [estado, setEstado] = React.useState<Estado>("upload");
  const [carregando, setCarregando] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);

  // Preview
  const [importadas, setImportadas] = React.useState<LinhaImportada[]>([]);
  const [rejeitadas, setRejeitadas] = React.useState<LinhaRejeitada[]>([]);
  const [linhasXlsx, setLinhasXlsx] = React.useState<LinhaXlsx[]>([]);

  // Sucesso
  const [totalCriadas, setTotalCriadas] = React.useState(0);

  function resetar() {
    setEstado("upload");
    setCarregando(false);
    setErro(null);
    setImportadas([]);
    setRejeitadas([]);
    setLinhasXlsx([]);
    setTotalCriadas(0);
    if (inputRef.current) {
      inputRef.current.value = "";
    }
  }

  function handleOpenChange(novoOpen: boolean) {
    if (carregando) return;
    setOpen(novoOpen);
    if (!novoOpen) resetar();
  }

  async function handleArquivoSelecionado(e: React.ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0];
    if (!arquivo) return;

    setErro(null);
    setCarregando(true);

    try {
      // Parseia o xlsx no client (lib pura)
      const buffer = await arquivo.arrayBuffer();
      const linhas = await parseBonusXlsx(buffer);

      if (linhas.length === 0) {
        setErro("A planilha não contém linhas com dados. Verifique o arquivo.");
        setCarregando(false);
        return;
      }

      setLinhasXlsx(linhas);

      // Chama action de preview (match no servidor)
      const res = await previewImportacaoBonus({ folhaId, linhasXlsx: linhas });

      if (!res.ok) {
        setErro(res.message);
        setCarregando(false);
        return;
      }

      setImportadas(res.importadas);
      setRejeitadas(res.rejeitadas);
      setEstado("preview");
    } catch (err) {
      setErro("Erro ao ler a planilha. Verifique se o arquivo é um xlsx válido.");
      console.error("[importar-xlsx-dialog] parseBonusXlsx:", err);
    } finally {
      setCarregando(false);
    }
  }

  async function handleConfirmar() {
    if (importadas.length === 0) return;

    setCarregando(true);
    setErro(null);

    const res = await importarBonusXlsxEmLote({ folhaId, linhasParaImportar: importadas });

    setCarregando(false);

    if (!res.ok) {
      setErro(res.message);
      return;
    }

    setTotalCriadas(res.criadas);
    setEstado("sucesso");
  }

  function handleFechar() {
    setOpen(false);
    resetar();
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 py-2.5 text-sm font-semibold text-foreground shadow-sm hover:bg-muted transition-colors"
        >
          <FileSpreadsheet className="h-4 w-4" />
          Importar planilha
        </button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-2xl">
        {estado === "upload" && (
          <>
            <DialogHeader>
              <DialogTitle>Importar planilha</DialogTitle>
              <DialogDescription>
                Selecione um arquivo xlsx com as colunas: Nome · Salário Atual · % (multiplicador) · Bônus.
                Colaboradores já na folha serão ignorados automaticamente.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4">
              <label
                htmlFor="bonus-xlsx-input"
                className={`flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-border bg-muted/30 px-6 py-10 cursor-pointer transition-colors hover:bg-muted/50 ${carregando ? "pointer-events-none opacity-60" : ""}`}
              >
                {carregando ? (
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                ) : (
                  <Upload className="h-8 w-8 text-muted-foreground" />
                )}
                <span className="text-sm font-medium text-foreground">
                  {carregando ? "Carregando planilha..." : "Selecionar arquivo .xlsx"}
                </span>
                <span className="text-xs text-muted-foreground">
                  Clique para selecionar ou arraste o arquivo aqui
                </span>
                <input
                  ref={inputRef}
                  id="bonus-xlsx-input"
                  type="file"
                  accept=".xlsx"
                  className="sr-only"
                  onChange={handleArquivoSelecionado}
                  disabled={carregando}
                />
              </label>

              {erro && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{erro}</span>
                </div>
              )}

              <div className="flex justify-end border-t border-border pt-4">
                <button
                  type="button"
                  onClick={() => handleOpenChange(false)}
                  disabled={carregando}
                  className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </>
        )}

        {estado === "preview" && (
          <>
            <DialogHeader>
              <DialogTitle>Pré-visualização da importação</DialogTitle>
              <DialogDescription>
                Revise o que será importado antes de confirmar.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
              {/* Serão importadas */}
              <section>
                <h3 className="mb-2 text-sm font-semibold text-foreground">
                  Serão importadas ({importadas.length})
                </h3>

                {importadas.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    Nenhum colaborador elegível no xlsx.
                  </p>
                ) : (
                  <div className="relative overflow-x-auto rounded-lg border border-border">
                    <table className="table-fixed w-full text-sm">
                      <colgroup>
                        <col style={{ width: "auto" }} />
                        <col style={{ width: 130 }} />
                        <col style={{ width: 90 }} />
                        <col style={{ width: 120 }} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-border bg-muted/40">
                          <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Nome
                          </th>
                          <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Salário snapshot
                          </th>
                          <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Mult.
                          </th>
                          <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Valor bruto
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {importadas.map((linha, i) => (
                          <tr key={i} className="bg-card hover:bg-muted/30">
                            <td className="px-3 py-2 text-sm text-foreground truncate max-w-0">
                              <span className="block truncate" title={linha.nome_xlsx}>
                                {linha.nome_xlsx}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right text-sm tabular-nums text-muted-foreground">
                              {brl.format(linha.snapshot_salario)}
                            </td>
                            <td className="px-3 py-2 text-right text-sm tabular-nums text-muted-foreground">
                              {linha.multiplicador != null
                                ? linha.multiplicador.toFixed(2)
                                : "—"}
                            </td>
                            <td className="px-3 py-2 text-right text-sm tabular-nums font-semibold text-foreground">
                              {brl.format(linha.valor_bruto)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Não importadas */}
              {rejeitadas.length > 0 && (
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
                    Não importadas ({rejeitadas.length})
                  </h3>
                  <div className="relative overflow-x-auto rounded-lg border border-border">
                    <table className="table-fixed w-full text-sm">
                      <colgroup>
                        <col style={{ width: "auto" }} />
                        <col style={{ width: 220 }} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-border bg-muted/40">
                          <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Nome no xlsx
                          </th>
                          <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                            Motivo
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {rejeitadas.map((linha, i) => (
                          <tr key={i} className="bg-card hover:bg-muted/30">
                            <td className="px-3 py-2 text-sm text-muted-foreground truncate max-w-0">
                              <span className="block truncate" title={linha.nome_xlsx}>
                                {linha.nome_xlsx}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-sm text-amber-700">
                              {MOTIVO_LABEL[linha.motivo] ?? linha.motivo}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {erro && (
                <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                  <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{erro}</span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border pt-4">
              <button
                type="button"
                onClick={resetar}
                disabled={carregando}
                className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
              >
                Voltar
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenChange(false)}
                  disabled={carregando}
                  className="rounded-lg px-3 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={handleConfirmar}
                  disabled={carregando || importadas.length === 0}
                  className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red/90 transition-colors disabled:opacity-50"
                >
                  {carregando && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirmar importação ({importadas.length})
                </button>
              </div>
            </div>
          </>
        )}

        {estado === "sucesso" && (
          <>
            <DialogHeader>
              <DialogTitle>Importação concluída</DialogTitle>
            </DialogHeader>

            <div className="flex flex-col items-center gap-4 py-6">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
                <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              </div>
              <p className="text-center text-sm text-foreground">
                <span className="font-semibold">{totalCriadas}</span>{" "}
                {totalCriadas === 1 ? "colaborador importado" : "colaboradores importados"}.
              </p>
            </div>

            <div className="flex justify-end border-t border-border pt-4">
              <button
                type="button"
                onClick={handleFechar}
                className="inline-flex items-center gap-2 rounded-lg bg-california-red px-4 py-2 text-sm font-semibold text-white hover:bg-california-red/90 transition-colors"
              >
                Fechar
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
