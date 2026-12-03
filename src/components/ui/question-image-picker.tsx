"use client";

import { useState } from "react";
import { ImagePlus, Search, Trash2, Upload } from "lucide-react";

interface ImageSearchResult {
  title: string;
  imageUrl: string;
  sourceUrl: string;
}

interface QuestionImagePickerProps {
  imageUrl: string | null | undefined;
  imageCaption: string | null | undefined;
  suggestedQuery?: string;
  onChange: (patch: {
    imageUrl: string | null;
    imageCaption: string | null;
  }) => void;
}

async function compressImageFile(file: File): Promise<string> {
  if (file.size > 4 * 1024 * 1024) {
    throw new Error("A imagem ultrapassa o limite de 4 MB.");
  }
  const allowed = ["image/png", "image/jpeg", "image/webp", "image/gif"];
  if (!allowed.includes(file.type)) {
    throw new Error("Envie uma imagem PNG, JPG, WebP ou GIF.");
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Erro ao ler o arquivo."));
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      const img = new Image();
      img.onerror = () => reject(new Error("Imagem inválida."));
      img.onload = () => {
        const maxWidth = 960;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function QuestionImagePicker({
  imageUrl,
  imageCaption,
  suggestedQuery,
  onChange,
}: QuestionImagePickerProps) {
  const initialQuery =
    suggestedQuery ||
    (imageCaption?.startsWith("Sugestão de imagem:")
      ? imageCaption.replace("Sugestão de imagem:", "").trim()
      : "");

  const [openPanel, setOpenPanel] = useState(Boolean(imageUrl));
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [results, setResults] = useState<ImageSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [urlDraft, setUrlDraft] = useState(
    imageUrl && imageUrl.startsWith("https://") ? imageUrl : ""
  );
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSearch() {
    if (searchTerm.trim().length < 2) return;
    setSearching(true);
    setLocalError(null);
    try {
      const res = await fetch(
        `/api/images/search?q=${encodeURIComponent(searchTerm.trim())}`
      );
      const body = await res.json();
      if (res.ok) {
        setResults(body.results || []);
        if ((body.results || []).length === 0) {
          setLocalError("Nenhuma imagem encontrada para esse termo. Tente palavras mais simples.");
        }
      }
    } catch {
      setLocalError("Não foi possível buscar imagens agora.");
    } finally {
      setSearching(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setLocalError(null);
    try {
      const compressed = await compressImageFile(file);
      onChange({
        imageUrl: compressed,
        imageCaption:
          imageCaption && !imageCaption.startsWith("Sugestão de imagem:")
            ? imageCaption
            : file.name.replace(/\.[a-z0-9]+$/i, ""),
      });
      setOpenPanel(true);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : "Erro ao enviar imagem.");
    }
  }

  return (
    <div className="rounded-lg border border-[var(--hairline)] bg-[var(--bg-card)] p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpenPanel((v) => !v)}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent)] hover:underline"
        >
          <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>
            {imageUrl
              ? "Imagem anexada à questão"
              : initialQuery
                ? `Adicionar imagem (sugestão: "${initialQuery}")`
                : "Adicionar imagem ou diagrama (opcional)"}
          </span>
        </button>

        {imageUrl ? (
          <button
            type="button"
            onClick={() => {
              onChange({ imageUrl: null, imageCaption: null });
              setUrlDraft("");
            }}
            className="inline-flex items-center gap-1 text-xs text-[var(--mastery-critical)] hover:underline"
          >
            <Trash2 className="h-3 w-3" strokeWidth={1.5} />
            <span>Remover imagem</span>
          </button>
        ) : null}
      </div>

      {imageUrl ? (
        <div className="flex flex-wrap items-start gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={imageCaption || "Prévia da imagem da questão"}
            referrerPolicy="no-referrer"
            className="h-24 w-32 rounded-md border border-[var(--hairline)] bg-white object-contain p-1"
          />
          <div className="flex-1 min-w-44">
            <label className="block text-[11px] font-medium text-[var(--ink-muted)]">
              Legenda da imagem (opcional)
            </label>
            <input
              type="text"
              value={
                imageCaption && !imageCaption.startsWith("Sugestão de imagem:")
                  ? imageCaption
                  : ""
              }
              onChange={(e) =>
                onChange({ imageUrl, imageCaption: e.target.value || null })
              }
              placeholder="Ex.: Figura 1 — Diagrama de forças"
              className="ps-input mt-1 text-xs"
            />
          </div>
        </div>
      ) : null}

      {openPanel ? (
        <div className="space-y-2.5 border-t border-[var(--hairline)] pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]">
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Enviar do computador (até 4 MB)</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>

            <div className="flex flex-1 min-w-48 items-center gap-1.5">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar imagem educativa (ex: plano inclinado)"
                className="ps-input py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={searching}
                onClick={handleSearch}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
              >
                <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>{searching ? "..." : "Buscar"}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="Ou cole o link HTTPS de uma imagem (https://...)"
              className="ps-input py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                if (!urlDraft.trim().startsWith("https://")) {
                  setLocalError("Use um link começando com https://");
                  return;
                }
                setLocalError(null);
                onChange({
                  imageUrl: urlDraft.trim(),
                  imageCaption: imageCaption || null,
                });
              }}
              className="h-8 shrink-0 rounded-md border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
            >
              Usar link
            </button>
          </div>

          {localError ? (
            <p className="text-xs text-[var(--mastery-critical)]">{localError}</p>
          ) : null}

          {results.length > 0 ? (
            <div className="grid grid-cols-3 gap-2 pt-1 sm:grid-cols-6">
              {results.map((r) => (
                <button
                  key={r.imageUrl}
                  type="button"
                  onClick={() => {
                    onChange({
                      imageUrl: r.imageUrl,
                      imageCaption: r.title.slice(0, 120),
                    });
                    setResults([]);
                  }}
                  title={r.title}
                  className="group overflow-hidden rounded-md border border-[var(--hairline)] bg-white p-1 text-left hover:border-[var(--accent)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={r.imageUrl}
                    alt={r.title}
                    referrerPolicy="no-referrer"
                    className="h-14 w-full object-contain"
                  />
                  <p className="mt-1 truncate text-[10px] text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)]">
                    {r.title}
                  </p>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
