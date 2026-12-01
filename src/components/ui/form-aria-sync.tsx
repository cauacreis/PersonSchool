"use client";

import { useEffect, useRef } from "react";

export function useFormValidationSync(
  formRef: React.RefObject<HTMLFormElement | null>
) {
  const announcerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;

    const announcer = document.createElement("div");
    announcer.setAttribute("aria-live", "polite");
    announcer.classList.add("visually-hidden");
    document.body.append(announcer);
    announcerRef.current = announcer;

    const supportsUserInvalid = CSS.supports("selector(:user-invalid)");
    const dirtyState = new WeakMap<
      Element,
      { hasInteracted: boolean; hasBlurred: boolean }
    >();
    const flagged = new WeakSet<Element>();
    const announced = new WeakSet<Element>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let announcedField: Element | null = null;

    const linkError = (el: HTMLElement, shown: boolean) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const ids = (el.getAttribute("aria-describedby") || "")
        .split(/\s+/)
        .filter((id) => id && id !== errorId);
      if (shown) ids.push(errorId);
      if (ids.length > 0) el.setAttribute("aria-describedby", ids.join(" "));
      else el.removeAttribute("aria-describedby");
    };

    const announceError = (el: HTMLInputElement) => {
      const errorId = el.dataset.error;
      if (!errorId) return;
      const errorEl = document.getElementById(errorId);
      if (!errorEl) return;
      const labelText = el.labels?.[0]?.textContent?.trim() || "";
      const errText = errorEl.textContent?.trim() || "";
      if (!errText) return;
      clearTimeout(timer);
      announcer.textContent = "";
      announcedField = el;
      timer = setTimeout(() => {
        announcer.textContent = labelText
          ? `${labelText}: ${errText}`
          : errText;
      }, 450);
    };

    const syncControl = (el: Element, announce = false) => {
      if (
        !(
          el instanceof HTMLInputElement ||
          el instanceof HTMLSelectElement ||
          el instanceof HTMLTextAreaElement
        )
      ) {
        return;
      }

      const invalid = supportsUserInvalid
        ? el.matches(":user-invalid")
        : el.classList.contains("user-invalid-fallback");

      if (invalid) {
        if (announce && !announced.has(el) && el instanceof HTMLInputElement) {
          announceError(el);
          announced.add(el);
        }
        el.setAttribute("aria-invalid", "true");
        linkError(el, true);
        flagged.add(el);
      } else if (flagged.has(el) || el.getAttribute("aria-invalid") !== "true") {
        el.setAttribute("aria-invalid", "false");
        linkError(el, false);
        flagged.delete(el);
        announced.delete(el);
        if (announcedField === el) {
          clearTimeout(timer);
          announcer.textContent = "";
        }
      }
    };

    const updateFallback = (
      el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    ) => {
      const isValid = el.validity.valid;
      el.classList.toggle("user-invalid-fallback", !isValid);
      el.classList.toggle("user-valid-fallback", isValid);
    };

    form.querySelectorAll("input, select, textarea").forEach((el) => {
      el.setAttribute("aria-invalid", "false");
    });

    const onBlur = (e: Event) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      ) {
        if (!supportsUserInvalid) {
          const state = dirtyState.get(target) || {
            hasInteracted: false,
            hasBlurred: false,
          };
          state.hasBlurred = true;
          dirtyState.set(target, state);
          if (state.hasInteracted) updateFallback(target);
        }
        syncControl(target, true);
      }
    };

    const onInput = (e: Event) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      ) {
        if (!supportsUserInvalid) {
          const state = dirtyState.get(target) || {
            hasInteracted: false,
            hasBlurred: false,
          };
          state.hasInteracted = true;
          dirtyState.set(target, state);
          if (state.hasBlurred) updateFallback(target);
        }
        if (target.hasAttribute("aria-invalid")) syncControl(target, false);
      }
    };

    const onInvalid = (e: Event) => {
      const target = e.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLSelectElement ||
        target instanceof HTMLTextAreaElement
      ) {
        if (!supportsUserInvalid) {
          dirtyState.set(target, { hasInteracted: true, hasBlurred: true });
          updateFallback(target);
        }
        announced.add(target);
        syncControl(target, false);
      }
    };

    form.addEventListener("blur", onBlur, true);
    form.addEventListener("input", onInput);
    form.addEventListener("change", onBlur, true);
    form.addEventListener("invalid", onInvalid, true);

    return () => {
      clearTimeout(timer);
      form.removeEventListener("blur", onBlur, true);
      form.removeEventListener("input", onInput);
      form.removeEventListener("change", onBlur, true);
      form.removeEventListener("invalid", onInvalid, true);
      announcer.remove();
    };
  }, [formRef]);
}
