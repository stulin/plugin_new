import type { FieldKind, ScannedField, ScannedOption } from "../shared/types";
import { workdayRowScope } from "./adapters";

export interface ScanOptions {
  skipVisibility?: boolean;
}

export interface ScanResult {
  fields: ScannedField[];
}

type Target = Element | Element[];

let currentTargets = new Map<string, Target>();
let generation = 0;
let nextFormId = 1;
const formIds = new WeakMap<HTMLFormElement, number>();

const CONTROL_SELECTOR = [
  "input",
  "textarea",
  "select",
  '[role="combobox"]',
  '[aria-haspopup="listbox"]',
  '[contenteditable=""]',
  '[contenteditable="true"]',
].join(",");

const SKIPPED_INPUT_TYPES = new Set([
  "hidden",
  "password",
  "submit",
  "button",
  "reset",
  "image",
  "search",
]);

function attr(element: Element, name: string): string {
  return (element.getAttribute(name) ?? "").trim();
}

function clean(value: string | null | undefined): string {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function textById(element: Element, ids: string, root: Document | ShadowRoot): string {
  return ids
    .split(/\s+/)
    .map((id) => (id ? root.getElementById?.(id)?.textContent ?? "" : ""))
    .join(" ");
}

function parentAcrossShadow(node: Element): Element | null {
  if (node.parentElement) return node.parentElement;
  const root = node.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

function isHiddenByTree(element: Element, skipVisibility: boolean | undefined): boolean {
  let node: Element | null = element;
  while (node) {
    if (node.hasAttribute("hidden") || attr(node, "aria-hidden") === "true") return true;
    node = parentAcrossShadow(node);
  }
  if (skipVisibility) return false;
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  const visibilityAware = element as Element & {
    checkVisibility?: (options?: { checkOpacity?: boolean; checkVisibilityCSS?: boolean }) => boolean;
  };
  if (typeof visibilityAware.checkVisibility === "function") {
    try {
      if (
        !visibilityAware.checkVisibility({
          checkOpacity: true,
          checkVisibilityCSS: true,
        })
      ) {
        return true;
      }
    } catch {
      // Fall through to the explicit style and geometry checks.
    }
  }
  node = element;
  while (node) {
    const style = view.getComputedStyle(node);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      Number.parseFloat(style.opacity || "1") === 0
    ) {
      return true;
    }
    node = parentAcrossShadow(node);
  }
  const rect = element.getBoundingClientRect();
  if (
    rect.width <= 0 ||
    rect.height <= 0 ||
    rect.right <= 0 ||
    rect.bottom <= 0
  ) {
    return true;
  }
  return false;
}

function formKey(form: HTMLFormElement | null): string {
  if (!form) return "no-form";
  let id = formIds.get(form);
  if (!id) {
    id = nextFormId;
    nextFormId += 1;
    formIds.set(form, id);
  }
  return `form-${id}`;
}

function fieldLabel(element: Element, root: Document | ShadowRoot): string {
  const ariaLabelledBy = attr(element, "aria-labelledby");
  const fromAria = textById(element, ariaLabelledBy, root);
  if (clean(fromAria)) return clean(fromAria);

  const ariaLabel = attr(element, "aria-label");
  if (ariaLabel) return ariaLabel;

  const labels = (element as HTMLInputElement).labels;
  if (labels && labels.length > 0) {
    return clean(Array.from(labels).map((label) => label.textContent).join(" "));
  }

  const wrapping = element.closest("label");
  if (wrapping) return clean(wrapping.textContent);

  let parent = element.parentElement;
  for (let depth = 0; parent && depth < 3; depth += 1) {
    const controls = parent.querySelectorAll(CONTROL_SELECTOR);
    if (controls.length <= 2) {
      const label = parent.querySelector("label, legend");
      if (label && !label.contains(element)) {
        const value = clean(label.textContent);
        if (value) return value;
      }
    }
    parent = parent.parentElement;
  }

  return "";
}

function contextHints(element: Element): string[] {
  const hints: string[] = [];
  let node: Element | null = element;
  let depth = 0;
  while (node && node.tagName !== "HTML" && depth < 6) {
    const automationId = attr(node, "data-automation-id");
    if (automationId) hints.push(automationId);
    const role = attr(node, "role");
    if (role === "radiogroup" || role === "group") {
      const label = attr(node, "aria-label");
      if (label) hints.push(label);
    }
    node = node.parentElement;
    depth += 1;
  }
  return [...new Set(hints)];
}

function elementKind(element: Element): FieldKind | null {
  if (element instanceof HTMLSelectElement) return "select";
  if (element instanceof HTMLTextAreaElement) {
    return isComboboxLike(element) ? "combobox" : "textarea";
  }
  if (element instanceof HTMLInputElement) {
    const type = element.type.toLowerCase();
    if (SKIPPED_INPUT_TYPES.has(type)) return null;
    if (type === "file") return "file";
    if (type === "checkbox") return "checkbox";
    if (type === "radio") return "radio";
    if (isComboboxLike(element)) return "combobox";
    return "text";
  }
  if (isComboboxLike(element)) return "combobox";
  if (element instanceof HTMLElement && element.isContentEditable) return "contenteditable";
  if (attr(element, "contenteditable") === "" || attr(element, "contenteditable") === "true") {
    return "contenteditable";
  }
  return null;
}

function isComboboxLike(element: Element): boolean {
  return (
    attr(element, "role") === "combobox" ||
    attr(element, "aria-haspopup") === "listbox" ||
    attr(element, "aria-autocomplete") === "list"
  );
}

function optionsFor(element: Element): ScannedOption[] {
  if (element instanceof HTMLSelectElement) {
    return Array.from(element.options).map((option) => ({
      value: option.value,
      label: clean(option.textContent),
    }));
  }
  return [];
}

function hasValue(element: Element, kind: FieldKind): boolean {
  if (kind === "checkbox") return (element as HTMLInputElement).checked;
  if (kind === "select") {
    const select = element as HTMLSelectElement;
    return Boolean(select.value && select.value.trim());
  }
  if (kind === "text" || kind === "textarea") {
    return Boolean((element as HTMLInputElement | HTMLTextAreaElement).value.trim());
  }
  if (kind === "contenteditable") return Boolean(clean(element.textContent));
  if (kind === "combobox") {
    if (element instanceof HTMLInputElement) return Boolean(element.value.trim());
    const text = attr(element, "aria-valuetext") || clean(element.textContent);
    return Boolean(text) && !/^(select|choose|pick|please select|none|not selected)\b/i.test(text);
  }
  return false;
}

function requiredFlag(element: Element): boolean {
  return (
    element.hasAttribute("required") ||
    attr(element, "aria-required") === "true"
  );
}

function baseField(
  element: Element,
  ref: string,
  kind: FieldKind,
  root: Document | ShadowRoot,
): ScannedField {
  return {
    ref,
    kind,
    tag: element.tagName.toLowerCase(),
    type: attr(element, "type").toLowerCase(),
    label: fieldLabel(element, root),
    ariaLabel: attr(element, "aria-label"),
    name: attr(element, "name"),
    id: attr(element, "id"),
    placeholder: attr(element, "placeholder"),
    autocomplete: attr(element, "autocomplete"),
    automationId: attr(element, "data-automation-id"),
    contextHints: contextHints(element),
    options: optionsFor(element),
    hasValue: hasValue(element, kind),
    required: requiredFlag(element),
    rowScope: workdayRowScope(element),
  };
}

function radioGroupField(
  radios: HTMLInputElement[],
  ref: string,
  root: Document | ShadowRoot,
): ScannedField {
  const first = radios[0] as HTMLInputElement;
  let label = "";
  let ancestor: Element | null = first.parentElement;
  for (let depth = 0; ancestor && depth < 5; depth += 1) {
    const legend = ancestor.querySelector("legend");
    if (legend && clean(legend.textContent)) {
      label = clean(legend.textContent);
      break;
    }
    const group = ancestor.getAttribute("role");
    if (group === "radiogroup") {
      const groupLabel =
        attr(ancestor, "aria-label") ||
        textById(ancestor, attr(ancestor, "aria-labelledby"), root);
      if (clean(groupLabel)) {
        label = clean(groupLabel);
        break;
      }
    }
    ancestor = ancestor.parentElement;
  }
  if (!label) {
    const fallback = fieldLabel(first, root);
    if (radios.length > 1 && radios.some((radio) => clean(radio.labels?.[0]?.textContent) === clean(fallback))) {
      label = fallback;
    } else {
      label = fallback;
    }
  }
  return {
    ref,
    kind: "radio",
    tag: "input",
    type: "radio",
    label,
    ariaLabel: attr(first, "aria-label"),
    name: attr(first, "name"),
    id: attr(first, "id"),
    placeholder: "",
    autocomplete: attr(first, "autocomplete"),
    automationId: attr(first, "data-automation-id"),
    contextHints: contextHints(first),
    options: radios.map((radio) => ({
      value: radio.value,
      label: clean(radio.labels?.[0]?.textContent) || attr(radio, "aria-label") || radio.value,
    })),
    hasValue: radios.some((radio) => radio.checked),
    required: radios.some((radio) => radio.required),
    rowScope: workdayRowScope(first),
  };
}

function collectRoots(root: Document | ShadowRoot): Array<Document | ShadowRoot> {
  const roots: Array<Document | ShadowRoot> = [root];
  for (let index = 0; index < roots.length; index += 1) {
    const current = roots[index];
    if (!current) continue;
    for (const element of Array.from(current.querySelectorAll("*"))) {
      if (element.shadowRoot) roots.push(element.shadowRoot);
    }
  }
  return roots;
}

export function scanDocument(
  root: Document | ShadowRoot = document,
  options: ScanOptions = {},
): ScanResult {
  generation += 1;
  currentTargets = new Map();
  const fields: ScannedField[] = [];
  const roots = collectRoots(root);
  const rootsById = new Map<Document | ShadowRoot, number>();
  roots.forEach((currentRoot, index) => rootsById.set(currentRoot, index));
  const claimedRadioGroups = new Set<string>();

  for (const currentRoot of roots) {
    for (const element of Array.from(currentRoot.querySelectorAll(CONTROL_SELECTOR))) {
      const kind = elementKind(element);
      if (!kind) continue;
      if (isHiddenByTree(element, options.skipVisibility)) continue;
      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
      ) {
        const readOnly =
          element instanceof HTMLSelectElement ? false : element.readOnly;
        if (element.disabled || readOnly) continue;
        if (attr(element, "aria-disabled") === "true") continue;
      }
      if (attr(element, "aria-disabled") === "true") continue;
      if ((element as Element & { disabled?: boolean }).disabled === true) continue;

      if (kind === "radio") {
        const radio = element as HTMLInputElement;
        if (!radio.name) continue;
        const groupKey = `${rootsById.get(currentRoot) ?? "root"}::${formKey(radio.form)}::${radio.name}`;
        if (claimedRadioGroups.has(groupKey)) continue;
        claimedRadioGroups.add(groupKey);
        const group = Array.from(currentRoot.querySelectorAll('input[type="radio"]')).filter(
          (candidate): candidate is HTMLInputElement =>
            candidate instanceof HTMLInputElement &&
            candidate.name === radio.name &&
            candidate.form === radio.form &&
            !candidate.disabled &&
            !isHiddenByTree(candidate, options.skipVisibility),
        );
        if (!group.length) continue;
        const ref = `${generation}-${fields.length}`;
        currentTargets.set(ref, group);
        fields.push(radioGroupField(group, ref, currentRoot));
        if (fields.length >= 300) return { fields };
        continue;
      }

      const ref = `${generation}-${fields.length}`;
      currentTargets.set(ref, element);
      fields.push(baseField(element, ref, kind, currentRoot));
      if (fields.length >= 300) return { fields };
    }
  }
  return { fields };
}

export function resolveTarget(ref: string): Target | undefined {
  return currentTargets.get(ref);
}

export function latestGeneration(): number {
  return generation;
}
