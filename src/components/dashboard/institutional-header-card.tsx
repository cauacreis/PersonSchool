"use client";

import { useState } from "react";
import { Building2, Check, ChevronDown, ChevronUp, Save } from "lucide-react";

interface InstitutionalHeaderCardProps {
  initialFullName: string;
  initialInstitution: string;
  initialHeaderNote: string;
  initialEducationLevel: string;
}

export function InstitutionalHeaderCard({
  initialFullName,
  initialInstitution,
  initialHeaderNote,
  initialEducationLevel,
}: InstitutionalHeaderCardProps) {
  const hasConfigured = Boolean(
    initialInstitution.trim() || initialHeaderNote.trim()
  );
  const [open, setOpen] = useState(false);
  const [fullName, setFullName] = useState(initialFullName);
  const [institution, setInstitution] = useState(initialInstitution);
  const [headerNote, setHeaderNote] = useState(initialHeaderNote);
  const [educationLevel, setEducationLevel] = useState(initialEducationLevel);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim() || null,
          institution: institution.trim() || null,
          docxHeaderNote: headerNote.trim() || null,
          defaultEducationLevel: educationLevel.trim() || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) {
        setErrorMsg(body.error || "Não foi possível salvar.");
        return;
      }
      setStatusMsg(
        "Cabeçalho salvo! Ele já sai no topo dos próximos arquivos Word (.docx) e impressões A4."
      );
    } catch {
      setErrorMsg("Erro de rede ao salvar cabeçalho.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-10 rounded-2xl border border-[var(--hairline)] bg-[var(--bg-card)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)]">
            <Building2 className="h-4 w-4" strokeWidth={1.5} />
          </div>
          <div>
            <h2 className="text-sm font-medium text-[var(--ink-primary)]">
              Cabeçalho institucional para Word (.docx) e impressão A4
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              {hasConfigured
                ? `${institution || "Escola configurada"}${
                    headerNote ? ` · ${headerNote}` : ""
                  }`
                : "Adicione o nome da sua escola, rede de ensino e seu nome para sair automaticamente no topo das provas e planos."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--hairline-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-raised)]"
        >
          <span>{open ? "Fechar" : hasConfigured ? "Editar cabeçalho" : "Configurar cabeçalho"}</span>
          {open ? (
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.5} />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
          )}
        </button>
      </div>

      {open ? (
        <form onSubmit={handleSave} className="mt-5 space-y-4 border-t border-[var(--hairline)] pt-4">
          {errorMsg ? (
            <p className="rounded-lg bg-[var(--mastery-critical-soft)] px-3 py-2 text-xs text-[var(--mastery-critical)]">
              {errorMsg}
            </p>
          ) : null}
          {statusMsg ? (
            <p className="flex items-center gap-1.5 rounded-lg bg-[var(--mastery-proficient-soft)] px-3 py-2 text-xs text-[var(--mastery-proficient)]">
              <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
              <span>{statusMsg}</span>
            </p>
          ) : null}

          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label
                htmlFor="prof-institution"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Nome da escola / instituição
              </label>
              <input
                id="prof-institution"
                type="text"
                value={institution}
                onChange={(e) => setInstitution(e.target.value)}
                placeholder="Ex: Escola Estadual Prof. Maria da Silva"
                className="ps-input mt-1 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="prof-fullname"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Nome do professor(a) no cabeçalho
              </label>
              <input
                id="prof-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Ex: Prof. Carlos Henrique"
                className="ps-input mt-1 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="prof-header-note"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Linha complementar do cabeçalho (opcional)
              </label>
              <input
                id="prof-header-note"
                type="text"
                value={headerNote}
                onChange={(e) => setHeaderNote(e.target.value)}
                placeholder="Ex: Secretaria de Educação · Turno Matutino · Ano Letivo 2026"
                className="ps-input mt-1 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="prof-default-level"
                className="block text-xs font-medium text-[var(--ink-muted)]"
              >
                Nível de ensino padrão (opcional)
              </label>
              <input
                id="prof-default-level"
                type="text"
                value={educationLevel}
                onChange={(e) => setEducationLevel(e.target.value)}
                placeholder="Ex: Ensino Médio"
                className="ps-input mt-1 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 text-xs font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>{saving ? "Salvando..." : "Salvar cabeçalho escolar"}</span>
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
