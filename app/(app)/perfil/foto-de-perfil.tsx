"use client";

/**
 * Foto de perfil no /perfil (protótipo aprovado em 02/12/2026).
 *
 * - `AvatarPerfil`: o quadrado do cabeçalho. Foto quando houver; iniciais
 *   quando não houver ou quando a imagem não abrir.
 * - `CampoFotoPerfil`: a área "Foto de perfil" no topo do Editar. Adicionar,
 *   trocar e remover; nada é gravado até "Salvar alterações".
 * - `AjustarFotoDialog`: escolhido o arquivo, a pessoa arrasta e dá zoom no
 *   mesmo quadrado do avatar; sai um JPEG de 400x400.
 */
import * as React from "react";
import {
  Camera,
  ImagePlus,
  Trash2,
  ZoomIn,
  ZoomOut,
  RefreshCw,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  FOTO_LADO_SAIDA,
  FOTO_MIME_ACEITOS,
  FOTO_TAMANHO_MAX_MB,
  erroDoArquivoDeFoto,
} from "@/lib/perfil/foto-de-perfil";

const LADO_QUADRO = 260;

export function iniciaisDoNome(nome: string): string {
  const partes = nome.trim().split(/\s+/);
  if (partes.length === 0 || !partes[0]) return "?";
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase();
  return (partes[0][0] + partes[partes.length - 1][0]).toUpperCase();
}

export function AvatarPerfil({
  nome,
  foto,
  tamanho = "lg",
}: {
  nome: string;
  foto: string | null;
  tamanho?: "lg" | "md";
}) {
  const [falhou, setFalhou] = React.useState(false);
  React.useEffect(() => setFalhou(false), [foto]);
  const dim = tamanho === "lg" ? "h-20 w-20 text-2xl" : "h-16 w-16 text-xl";

  if (foto && !falhou) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- rota própria, já reduzida e em cache
      <img
        src={foto}
        alt={`Foto de ${nome}`}
        onError={() => setFalhou(true)}
        className={`${dim} shrink-0 rounded-2xl object-cover shadow-lg ring-1 ring-white/20`}
      />
    );
  }
  return (
    <div
      className={`flex ${dim} shrink-0 items-center justify-center rounded-2xl bg-california-red font-bold tracking-tight text-white shadow-lg ring-1 ring-white/20`}
      aria-hidden
    >
      {iniciaisDoNome(nome)}
    </div>
  );
}

export function CampoFotoPerfil({
  nome,
  foto,
  onChange,
}: {
  nome: string;
  /** URL da foto atual ou data URL da foto recortada ainda não salva. */
  foto: string | null;
  onChange: (foto: string | null) => void;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [original, setOriginal] = React.useState<string | null>(null);

  function escolher() {
    setErro(null);
    inputRef.current?.click();
  }

  function aoEscolher(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    const msg = erroDoArquivoDeFoto(f);
    if (msg) {
      setErro(msg);
      return;
    }
    const r = new FileReader();
    r.onload = () => setOriginal(String(r.result));
    r.readAsDataURL(f);
  }

  return (
    <div className="flex items-center gap-4 rounded-xl border border-border bg-muted/30 p-4">
      <div className="relative">
        <div className="rounded-2xl bg-[#171717] p-1">
          <AvatarPerfil nome={nome} foto={foto} tamanho="md" />
        </div>
        <button
          type="button"
          onClick={escolher}
          title={foto ? "Trocar foto" : "Adicionar foto"}
          aria-label={foto ? "Trocar foto" : "Adicionar foto"}
          className="absolute -bottom-1.5 -right-1.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-california-red text-white shadow hover:bg-california-red-hover"
        >
          <Camera className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <p className="text-sm font-semibold text-foreground">Foto de perfil</p>
          <p className="text-xs text-muted-foreground">
            JPG, PNG ou WebP, até {FOTO_TAMANHO_MAX_MB} MB. Sem foto, ficam as
            iniciais.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={escolher}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
          >
            {foto ? (
              <RefreshCw className="h-3.5 w-3.5" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5" />
            )}
            {foto ? "Trocar foto" : "Adicionar foto"}
          </button>
          {foto && (
            <button
              type="button"
              onClick={() => {
                setErro(null);
                onChange(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50 transition-colors"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remover
            </button>
          )}
        </div>
        {erro && <p className="text-xs text-red-700">{erro}</p>}
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={FOTO_MIME_ACEITOS.join(",")}
        className="hidden"
        onChange={aoEscolher}
      />

      {original && (
        <AjustarFotoDialog
          src={original}
          onCancelar={() => setOriginal(null)}
          onConfirmar={(url) => {
            onChange(url);
            setOriginal(null);
          }}
        />
      )}
    </div>
  );
}

function AjustarFotoDialog({
  src,
  onCancelar,
  onConfirmar,
}: {
  src: string;
  onCancelar: () => void;
  onConfirmar: (dataUrl: string) => void;
}) {
  const [img, setImg] = React.useState<HTMLImageElement | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [zoom, setZoom] = React.useState(1);
  const [pos, setPos] = React.useState({ x: 0, y: 0 });
  const arrasto = React.useRef<{
    x: number;
    y: number;
    px: number;
    py: number;
  } | null>(null);

  React.useEffect(() => {
    const i = new Image();
    i.onload = () => setImg(i);
    i.onerror = () => setErro("Não foi possível abrir esta imagem. Escolha outra.");
    i.src = src;
  }, [src]);

  // Escala-base: a imagem cobre o quadro inteiro no zoom 1.
  const base = img
    ? LADO_QUADRO / Math.min(img.naturalWidth, img.naturalHeight)
    : 1;
  const esc = base * zoom;
  const w = img ? img.naturalWidth * esc : 0;
  const h = img ? img.naturalHeight * esc : 0;

  const limitar = React.useCallback(
    (p: { x: number; y: number }) => {
      const mx = Math.max(0, (w - LADO_QUADRO) / 2);
      const my = Math.max(0, (h - LADO_QUADRO) / 2);
      return {
        x: Math.min(mx, Math.max(-mx, p.x)),
        y: Math.min(my, Math.max(-my, p.y)),
      };
    },
    [w, h],
  );

  React.useEffect(() => setPos((p) => limitar(p)), [zoom, limitar]);

  function confirmar() {
    if (!img) return;
    const c = document.createElement("canvas");
    c.width = FOTO_LADO_SAIDA;
    c.height = FOTO_LADO_SAIDA;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const k = FOTO_LADO_SAIDA / LADO_QUADRO;
    const left = LADO_QUADRO / 2 - w / 2 + pos.x;
    const top = LADO_QUADRO / 2 - h / 2 + pos.y;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, FOTO_LADO_SAIDA, FOTO_LADO_SAIDA);
    ctx.drawImage(img, left * k, top * k, w * k, h * k);
    onConfirmar(c.toDataURL("image/jpeg", 0.88));
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onCancelar()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Ajustar foto</DialogTitle>
          <DialogDescription>
            Arraste para enquadrar e use o zoom. O quadrado é o que aparece no
            perfil.
          </DialogDescription>
        </DialogHeader>

        {erro ? (
          <p className="text-sm text-red-700">{erro}</p>
        ) : (
          <>
            <div className="flex justify-center py-2">
              <div
                className="relative overflow-hidden rounded-2xl bg-muted cursor-grab active:cursor-grabbing touch-none select-none"
                style={{ width: LADO_QUADRO, height: LADO_QUADRO }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  arrasto.current = {
                    x: e.clientX,
                    y: e.clientY,
                    px: pos.x,
                    py: pos.y,
                  };
                }}
                onPointerMove={(e) => {
                  const a = arrasto.current;
                  if (!a) return;
                  setPos(
                    limitar({
                      x: a.px + e.clientX - a.x,
                      y: a.py + e.clientY - a.y,
                    }),
                  );
                }}
                onPointerUp={() => (arrasto.current = null)}
                onPointerCancel={() => (arrasto.current = null)}
              >
                {img && (
                  // eslint-disable-next-line @next/next/no-img-element -- prévia local (data URL)
                  <img
                    src={src}
                    alt="Prévia da foto"
                    draggable={false}
                    className="absolute max-w-none pointer-events-none"
                    style={{
                      width: w,
                      height: h,
                      left: LADO_QUADRO / 2 - w / 2 + pos.x,
                      top: LADO_QUADRO / 2 - h / 2 + pos.y,
                    }}
                  />
                )}
                <div className="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-inset ring-white/70" />
              </div>
            </div>

            <div className="flex items-center gap-3 px-2">
              <ZoomOut className="h-4 w-4 text-muted-foreground" />
              <input
                type="range"
                min={1}
                max={3}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                aria-label="Zoom"
                className="flex-1 accent-[#E74B56]"
              />
              <ZoomIn className="h-4 w-4 text-muted-foreground" />
            </div>
          </>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onCancelar}
            className="rounded-lg border border-border bg-white px-3 py-1.5 text-sm font-medium hover:bg-muted transition-colors"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={confirmar}
            disabled={!img}
            className="rounded-lg bg-california-red px-3 py-1.5 text-sm font-medium text-white hover:bg-california-red/90 transition-colors disabled:opacity-50"
          >
            Usar esta foto
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
