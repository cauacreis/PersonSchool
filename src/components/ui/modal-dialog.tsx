"use client";

import { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  size?: "md" | "lg";
  preventBackdropDismiss?: boolean;
  children: React.ReactNode;
}

export function ModalDialog({
  open,
  onClose,
  title,
  description,
  size = "md",
  preventBackdropDismiss = false,
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = "";
      onClose();
    };

    const handleCancel = (e: Event) => {
      if (preventBackdropDismiss) {
        e.preventDefault();
      }
    };

    // Fallback for browsers lacking HTMLDialogElement closedby="any"
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (
        !preventBackdropDismiss &&
        pressedOutside &&
        isOutside(e) &&
        dialog.open
      ) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [onClose, preventBackdropDismiss]);

  return (
    <dialog
      ref={dialogRef}
      className="ps-dialog"
      data-size={size}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      {...({
        closedby: preventBackdropDismiss ? "none" : "any",
      } as Record<string, string>)}
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1
              id={titleId}
              className="text-lg font-medium text-[var(--ink-primary)]"
            >
              {title}
            </h1>
            {description ? (
              <p
                id={descId}
                className="mt-1 text-sm text-[var(--ink-secondary)]"
              >
                {description}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Fechar janela"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--hairline)] bg-[var(--bg-surface)] text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-raised)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
        <div className="mt-4">{children}</div>
      </div>
    </dialog>
  );
}
