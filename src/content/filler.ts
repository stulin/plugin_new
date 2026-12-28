import { normalizeText } from "../shared/matcher";
import type { FillStatus } from "../shared/types";

export interface FillOutcome {
  status: FillStatus;
  message?: string;
}

type Target = Element | Element[];

const UNSUPPORTED_INPUT_TYPES = new Set([
  "date",
  "datetime-local",
  "month",
  "week",
  "time",
  "range",
  "color",
]);

function normalized(value: string): string {
  return normalizeText(value);
}

export function parseBooleanValue(value: string): boolean {
  const text = normalized(value);
  if (!text) return false;
  if (/^(no|false|0|off|unchecked|decline|declined|do not|don t)\b/.test(text)) return false;
  return true;
}

export function optionScore(desired: string, candidate: string, candidateValue = ""): number {
  const want = normalized(desired);
  const label = normalized(candidate);
  const raw = normalized(candidateValue);
  if (!want) return 0;
  if (want === label || (raw && want === raw)) return 1;
  if (label && (` ${label} `.includes(` ${want} `) || ` ${want} `.includes(` ${label} `))) {
    return 0.94;
  }
  if (raw && (` ${raw} `.includes(` ${want} `) || ` ${want} `.includes(` ${raw} `))) {
    return 0.9;
  }

  const wantTokens = new Set(want.split(" ").filter(Boolean));
  const labelTokens = new Set(label.split(" ").filter(Boolean));
  if (labelTokens.size > 0 && [...labelTokens].every((token) => wantTokens.has(token))) {
    return 0.82;
  }
  if (wantTokens.size > 0 && [...wantTokens].every((token) => labelTokens.has(token))) {
    return 0.74;
  }

  const overlap = [...wantTokens].filter((token) => labelTokens.has(token)).length;
  const ratio = overlap / Math.max(wantTokens.size, labelTokens.size, 1);
  return ratio >= 0.75 ? ratio * 0.8 : 0;
}

function pickBestOption<T>(
  items: T[],
  desired: string,
  textOf: (item: T) => string,
  valueOf: (item: T) => string,
): { item: T; score: number } | null {
  let best: { item: T; score: number } | null = null;
  let second = 0;
  let tie = false;
  for (const item of items) {
    const score = optionScore(desired, textOf(item), valueOf(item));
    if (!best || score > best.score) {
      second = best?.score ?? 0;
      best = { item, score };
      tie = false;
    } else if (score === best.score && score > 0) {
      second = score;
      tie = true;
    } else if (score > second) {
      second = score;
    }
  }
  if (!best || best.score < 0.7) return null;
  if (tie || best.score - second < 0.04) return null;
  return best;
}

function nativeSet<T extends Element>(element: T, property: string, value: unknown): void {
  const view = element.ownerDocument.defaultView;
  const prototype = Object.getPrototypeOf(element);
  let cursor = prototype;
  let descriptor: PropertyDescriptor | undefined;
  while (cursor && !descriptor) {
    descriptor = Object.getOwnPropertyDescriptor(cursor, property);
    cursor = Object.getPrototypeOf(cursor);
  }
  if (descriptor?.set) {
    descriptor.set.call(element, value);
  } else {
    (element as unknown as Record<string, unknown>)[property] = value;
  }
  void view;
}

function fireInput(element: Element, value: string): void {
  const view = element.ownerDocument.defaultView;
  if (view && typeof view.InputEvent === "function") {
    element.dispatchEvent(
      new view.InputEvent("input", {
        bubbles: true,
        composed: true,
        inputType: "insertText",
        data: value,
      }),
    );
  } else {
    element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  }
  element.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
}

function fillTextLike(element: HTMLInputElement | HTMLTextAreaElement, value: string): FillOutcome {
  if (element.disabled || element.readOnly) return { status: "unsupported", message: "Read-only field" };
  if (element instanceof HTMLInputElement && UNSUPPORTED_INPUT_TYPES.has(element.type.toLowerCase())) {
    return {
      status: "unsupported",
      message: "This date or constrained picker needs manual input",
    };
  }
  const combobox =
    element.getAttribute("role") === "combobox" ||
    element.getAttribute("aria-autocomplete") === "list" ||
    element.getAttribute("aria-haspopup") === "listbox";
  if (combobox) {
    return { status: "unsupported", message: "Choose the custom dropdown value manually" };
  }
  if (element.value === value) return { status: "already-set" };
  element.focus();
  nativeSet(element, "value", value);
  fireInput(element, value);
  const accepted = element.value;
  element.blur();
  if (accepted !== value) {
    return {
      status: "unsupported",
      message: "The page did not accept this value; enter it manually",
    };
  }
  return { status: "filled" };
}

function fillSelect(element: HTMLSelectElement, value: string): FillOutcome {
  const options = Array.from(element.options);
  const choice = pickBestOption(
    options,
    value,
    (option) => option.textContent ?? "",
    (option) => option.value,
  );
  if (!choice) return { status: "no-option-match", message: "No matching option" };
  if (element.value === choice.item.value) return { status: "already-set" };
  element.focus();
  nativeSet(element, "value", choice.item.value);
  fireInput(element, value);
  const accepted = element.value === choice.item.value;
  element.blur();
  if (!accepted) {
    return {
      status: "unsupported",
      message: "The page rejected this selection; choose it manually",
    };
  }
  return { status: "filled" };
}

function fillCheckbox(element: HTMLInputElement, value: string): FillOutcome {
  if (element.disabled) return { status: "unsupported", message: "Disabled field" };
  const desired = parseBooleanValue(value);
  if (element.checked === desired) return { status: "already-set" };
  element.click();
  if (element.checked !== desired) {
    return { status: "unsupported", message: "The page rejected this checkbox change" };
  }
  return { status: "filled" };
}

function fillRadioGroup(radios: HTMLInputElement[], value: string): FillOutcome {
  const first = radios[0];
  if (!first) return { status: "unsupported", message: "Empty radio group" };
  if (radios.some((radio) => !radio.isConnected)) {
    return { status: "stale", message: "The page changed; scan again" };
  }
  if (
    radios.some(
      (radio) =>
        radio.type !== "radio" ||
        radio.name !== first.name ||
        radio.form !== first.form,
    )
  ) {
    return { status: "stale", message: "The choice group changed; scan again" };
  }
  if (radios.some((radio) => radio.disabled)) {
    return { status: "unsupported", message: "Some choices are disabled" };
  }
  const choice = pickBestOption(
    radios,
    value,
    (radio) =>
      radio.labels?.[0]?.textContent?.trim() ||
      radio.getAttribute("aria-label") ||
      radio.value,
    (radio) => radio.value,
  );
  if (!choice) return { status: "no-option-match", message: "No matching choice" };
  if (choice.item.checked) return { status: "already-set" };
  choice.item.click();
  if (!choice.item.checked) {
    return { status: "unsupported", message: "The page rejected this choice" };
  }
  return { status: "filled" };
}

export async function fillTarget(target: Target, desiredValue: string): Promise<FillOutcome> {
  const value = String(desiredValue ?? "");
  if (Array.isArray(target)) {
    const radios = target.filter((item): item is HTMLInputElement => item instanceof HTMLInputElement);
    if (!radios.length) return { status: "unsupported", message: "Empty radio group" };
    if (radios.length !== target.length) {
      return { status: "stale", message: "The choice group changed; scan again" };
    }
    return fillRadioGroup(radios, value);
  }

  const element = target;
  if (!element.isConnected) return { status: "stale", message: "Page changed; scan again" };
  if (element instanceof HTMLInputElement) {
    const type = element.type.toLowerCase();
    if (type === "checkbox") return fillCheckbox(element, value);
    if (type === "radio") return fillRadioGroup([element], value);
    if (type === "file") return { status: "unsupported", message: "File upload is not available yet" };
    return fillTextLike(element, value);
  }
  if (element instanceof HTMLTextAreaElement) return fillTextLike(element, value);
  if (element instanceof HTMLSelectElement) return fillSelect(element, value);
  if (
    element instanceof HTMLElement &&
    (element.isContentEditable ||
      element.getAttribute("contenteditable") === "true" ||
      element.getAttribute("contenteditable") === "")
  ) {
    if (element.getAttribute("aria-readonly") === "true") {
      return { status: "unsupported", message: "Read-only editor" };
    }
    if (element.textContent === value) return { status: "already-set" };
    if (element.childElementCount > 0) {
      return {
        status: "unsupported",
        message: "This rich-text editor needs manual input",
      };
    }
    element.focus();
    const documentApi = element.ownerDocument;
    let inserted = false;
    if (typeof documentApi.execCommand === "function") {
      try {
        const selection = documentApi.getSelection();
        const range = documentApi.createRange();
        range.selectNodeContents(element);
        selection?.removeAllRanges();
        selection?.addRange(range);
        inserted = documentApi.execCommand("insertText", false, value);
      } catch {
        inserted = false;
      }
    }
    if (!inserted) element.textContent = value;
    fireInput(element, value);
    const accepted = element.textContent === value;
    element.blur();
    if (!accepted) {
      return {
        status: "unsupported",
        message: "The editor did not accept this value; enter it manually",
      };
    }
    return { status: "filled" };
  }
  return { status: "unsupported", message: "Unsupported field type" };
}
