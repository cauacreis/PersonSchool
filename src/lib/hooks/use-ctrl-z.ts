"use client";

import { useEffect, useRef } from "react";

/**
 * Executa `onUndo` ao pressionar Ctrl+Z (ou Cmd+Z no Mac) quando o foco
 * não está dentro de um campo editável (onde o navegador faz o Ctrl+Z nativo de texto).
 */
export function useCtrlZ(enabled: boolean, onUndo: () => void) {
  const callbackRef = useRef(onUndo);

  useEffect(() => {
    callbackRef.current = onUndo;
  }, [onUndo]);

  useEffect(() => {
    if (!enabled) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "z") return;

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable
      ) {
        return;
      }

      e.preventDefault();
      callbackRef.current();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled]);
}
