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
const COMBOBOX_WAIT_MS = 350;
const COMBOBOX_POLL_MS = 25;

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

function isComboboxElement(element: Element): boolean {
  return (
    element.getAttribute("role") === "combobox" ||
    element.getAttribute("aria-haspopup") === "listbox" ||
    element.getAttribute("aria-autocomplete") === "list"
  );
}

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForValue<T>(
  read: () => T | null | undefined,
  timeoutMs = COMBOBOX_WAIT_MS,
): Promise<T | null> {
  const started = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - started >= timeoutMs) return null;
    await pause(COMBOBOX_POLL_MS);
  }
}

function optionText(option: Element): string {
  return (
    option.getAttribute("aria-label")?.trim() ||
    option.textContent?.replace(/\s+/g, " ").trim() ||
    ""
  );
}

function optionValue(option: Element): string {
  return (
    option.getAttribute("data-value") ||
    option.getAttribute("value") ||
    option.getAttribute("aria-label") ||
    option.textContent ||
    ""
  ).trim();
}

function elementIsUsable(element: Element): boolean {
  if (!element.isConnected) return false;
  if (element.closest("[hidden]") || element.getAttribute("aria-hidden") === "true") return false;
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  let node: Element | null = element;
  while (node) {
    const style = view.getComputedStyle(node);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      Number.parseFloat(style.opacity || "1") === 0
    ) {
      return false;
    }
    node = node.parentElement;
  }
  const layoutAvailable = element.ownerDocument.body?.getClientRects().length > 0;
  return !layoutAvailable || element.getClientRects().length > 0;
}

function optionCandidates(trigger: Element): Element[] {
  const options: Element[] = [];
  const roots: Array<Document | ShadowRoot> = [];
  const root = trigger.getRootNode();
  if (root instanceof Document || root instanceof ShadowRoot) roots.push(root);
  if (!roots.includes(trigger.ownerDocument)) roots.push(trigger.ownerDocument);

  const controlledIds = `${trigger.getAttribute("aria-controls") ?? ""} ${
    trigger.getAttribute("aria-owns") ?? ""
  }`
    .split(/\s+/)
    .filter(Boolean);
  for (const id of controlledIds) {
    for (const searchRoot of roots) {
      const container = searchRoot.getElementById(id);
      if (!container) continue;
      if (container.getAttribute("role") === "option") options.push(container);
      options.push(...Array.from(container.querySelectorAll('[role="option"]')));
    }
  }

  if (!options.length) {
    const listboxes = Array.from(
      trigger.ownerDocument.querySelectorAll('[role="listbox"]'),
    ).filter(
      (listbox) =>
        elementIsUsable(listbox) &&
        listbox.querySelector('[role="option"]') !== null,
    );
    if (listboxes.length === 1) {
      options.push(...Array.from(listboxes[0]?.querySelectorAll('[role="option"]') ?? []));
    }
  }

  return Array.from(new Set(options)).filter(
    (option) =>
      elementIsUsable(option) &&
      !option.hasAttribute("disabled") &&
      option.getAttribute("aria-disabled") !== "true",
  );
}

function closeCombobox(trigger: Element): void {
  const view = trigger.ownerDocument.defaultView;
  if (view) {
    trigger.dispatchEvent(
      new view.KeyboardEvent("keydown", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
    trigger.dispatchEvent(
      new view.KeyboardEvent("keyup", {
        key: "Escape",
        code: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
  }
  if (trigger instanceof HTMLElement) trigger.blur();
}

function activateOption(option: Element): void {
  const view = option.ownerDocument.defaultView;
  if (!(option instanceof HTMLElement) || !view) return;
  const Pointer = (view as unknown as { PointerEvent?: typeof PointerEvent }).PointerEvent;
  if (Pointer) {
    option.dispatchEvent(
      new Pointer("pointerdown", {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerType: "mouse",
        isPrimary: true,
      }),
    );
  }
  option.dispatchEvent(
    new view.MouseEvent("mousedown", {
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  );
  option.dispatchEvent(
    new view.MouseEvent("mouseup", {
      bubbles: true,
      cancelable: true,
      composed: true,
    }),
  );
  option.click();
}

function comboboxText(element: Element): string {
  if (element instanceof HTMLInputElement) return element.value;
  return element.getAttribute("aria-valuetext")?.trim() || element.textContent?.trim() || "";
}

async function fillCombobox(element: Element, value: string): Promise<FillOutcome> {
  if (!(element instanceof HTMLElement)) {
    return { status: "unsupported", message: "Unsupported custom dropdown" };
  }
  const disabled =
    (element as Element & { disabled?: boolean }).disabled === true ||
    element.getAttribute("aria-disabled") === "true";
  if (disabled) return { status: "unsupported", message: "Disabled field" };
  if (
    (element instanceof HTMLInputElement && element.readOnly) ||
    element.getAttribute("aria-readonly") === "true"
  ) {
    return { status: "unsupported", message: "Read-only field" };
  }
  const input = element instanceof HTMLInputElement ? element : null;
  const originalValue = input?.value ?? "";
  const current = comboboxText(element);
  if (normalizeText(current) === normalizeText(value)) return { status: "already-set" };

  let options = optionCandidates(element);
  if (!options.length) {
    element.focus();
    element.click();
    options = (await waitForValue(() => {
      const found = optionCandidates(element);
      return found.length ? found : null;
    })) ?? [];
  }
  if (!options.length && input) {
    input.focus();
    nativeSet(input, "value", value);
    fireInput(input, value);
    options = (await waitForValue(() => {
      const found = optionCandidates(element);
      return found.length ? found : null;
    })) ?? [];
  }
  if (!options.length) {
    if (input) {
      nativeSet(input, "value", originalValue);
      fireInput(input, originalValue);
    }
    closeCombobox(element);
    return {
      status: "unsupported",
      message: "Could not open this custom dropdown; choose the value manually",
    };
  }

  const choice = pickBestOption(options, value, optionText, optionValue);
  if (!choice) {
    if (input) {
      nativeSet(input, "value", originalValue);
      fireInput(input, originalValue);
    }
    closeCombobox(element);
    return { status: "no-option-match", message: "No matching option was found" };
  }

  const chosenLabel = optionText(choice.item);
  const chosenValue = optionValue(choice.item);
  const selectedBefore = choice.item.getAttribute("aria-selected") === "true";
  activateOption(choice.item);
  const verified = await waitForValue(() => {
    const text = normalizeText(comboboxText(element));
    const desired = normalizeText(value);
    const label = normalizeText(chosenLabel);
    const raw = normalizeText(chosenValue);
    if (text && (text === desired || text === label || (raw && text === raw))) return true;
    if (text && label && text.includes(label)) return true;
    const active = element.getAttribute("aria-activedescendant");
    if (active && choice.item.id && active === choice.item.id) return true;
    if (!selectedBefore && choice.item.getAttribute("aria-selected") === "true") return true;
    return false;
  }, 500);
  if (!verified) {
    closeCombobox(element);
    return {
      status: "unsupported",
      message: "The custom dropdown changed but the selection could not be verified",
    };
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
    if (isComboboxElement(element)) return fillCombobox(element, value);
    return fillTextLike(element, value);
  }
  if (element instanceof HTMLTextAreaElement) {
    return isComboboxElement(element)
      ? fillCombobox(element, value)
      : fillTextLike(element, value);
  }
  if (element instanceof HTMLSelectElement) return fillSelect(element, value);
  if (isComboboxElement(element)) return fillCombobox(element, value);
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
