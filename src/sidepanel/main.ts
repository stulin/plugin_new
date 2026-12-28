import {
  createEmptyProfile,
  emptyAnswerRule,
  emptyEducation,
  emptyWork,
  hasUsableProfile,
  LEGACY_PROFILE_STORAGE_KEY,
  normalizeProfile,
  PROFILE_STORAGE_KEY,
} from "../shared/profile";
import {
  LICENSE_STORAGE_KEY,
  verifyLicenseToken,
  type Entitlement,
} from "../shared/license";
import { matchFields } from "../shared/matcher";
import {
  createVault,
  isVaultRecord,
  MIN_PASSPHRASE_LENGTH,
  openVault,
  resealVault,
  unlockVault,
  VAULT_STORAGE_KEY,
  type VaultRecord,
} from "../shared/vault";
import type {
  ContentRequest,
  ContentResponse,
  Education,
  FillResult,
  PersonalInfo,
  Profile,
  ScannedField,
  Suggestion,
  WorkExperience,
} from "../shared/types";
import { forcedTestTabId, TEST_HOOKS_ENABLED } from "./tab-context";

declare const __APPLYLORE_CHECKOUT_URL__: string;
declare const __APPLYLORE_SUPPORT_EMAIL__: string;

const CHECKOUT_URL = __APPLYLORE_CHECKOUT_URL__;
const SUPPORT_EMAIL = __APPLYLORE_SUPPORT_EMAIL__;
const FREE_ANSWER_RULE_LIMIT = 3;

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing UI element: ${id}`);
  return node as T;
}

const autofillTab = byId<HTMLButtonElement>("autofillTab");
const profileTab = byId<HTMLButtonElement>("profileTab");
const proTab = byId<HTMLButtonElement>("proTab");
const autofillView = byId<HTMLElement>("autofillView");
const profileView = byId<HTMLElement>("profileView");
const proView = byId<HTMLElement>("proView");
const globalStatus = byId<HTMLDivElement>("globalStatus");
const stageRail = byId<HTMLOListElement>("stageRail");
const readinessRing = byId<HTMLDivElement>("readinessRing");
const readinessValue = byId<HTMLSpanElement>("readinessValue");
const readinessCaption = byId<HTMLSpanElement>("readinessCaption");
const atsName = byId<HTMLElement>("atsName");
const fieldCount = byId<HTMLSpanElement>("fieldCount");
const scanButton = byId<HTMLButtonElement>("scanButton");
const fillButton = byId<HTMLButtonElement>("fillButton");
const fillSummary = byId<HTMLDivElement>("fillSummary");
const reviewToolbar = byId<HTMLDivElement>("reviewToolbar");
const filterAll = byId<HTMLButtonElement>("filterAll");
const filterReady = byId<HTMLButtonElement>("filterReady");
const filterAttention = byId<HTMLButtonElement>("filterAttention");
const selectRecommended = byId<HTMLButtonElement>("selectRecommended");
const clearSelection = byId<HTMLButtonElement>("clearSelection");
const suggestionsHost = byId<HTMLDivElement>("suggestions");
const autofillHint = byId<HTMLDivElement>("autofillHint");
const profileForm = byId<HTMLFormElement>("profileForm");
const profileFields = byId<HTMLDivElement>("profileFields");
const profileStatus = byId<HTMLDivElement>("profileStatus");
const profileReadiness = byId<HTMLSpanElement>("profileReadiness");
const profileMeterFill = byId<HTMLElement>("profileMeterFill");
const saveProfileButton = byId<HTMLButtonElement>("saveProfileButton");
const exportProfileButton = byId<HTMLButtonElement>("exportProfileButton");
const importProfileButton = byId<HTMLButtonElement>("importProfileButton");
const clearProfileButton = byId<HTMLButtonElement>("clearProfileButton");
const importFile = byId<HTMLInputElement>("importFile");
const storageFootnote = byId<HTMLDivElement>("storageFootnote");
const onboardingView = byId<HTMLElement>("onboardingView");
const appRoot = byId<HTMLElement>("appRoot");
const onboardingTitle = byId<HTMLHeadingElement>("onboardingTitle");
const onboardingLead = byId<HTMLParagraphElement>("onboardingLead");
const vaultForm = byId<HTMLFormElement>("vaultForm");
const vaultCreateFields = byId<HTMLDivElement>("vaultCreateFields");
const vaultUnlockFields = byId<HTMLDivElement>("vaultUnlockFields");
const passphraseInput = byId<HTMLInputElement>("passphraseInput");
const passphraseConfirm = byId<HTMLInputElement>("passphraseConfirm");
const unlockPassphrase = byId<HTMLInputElement>("unlockPassphrase");
const consentCheckbox = byId<HTMLInputElement>("consentCheckbox");
const onboardingError = byId<HTMLDivElement>("onboardingError");
const vaultSubmitButton = byId<HTMLButtonElement>("vaultSubmitButton");
const resetVaultButton = byId<HTMLButtonElement>("resetVaultButton");
const proPlanName = byId<HTMLElement>("proPlanName");
const proPlanDetail = byId<HTMLElement>("proPlanDetail");
const proPlanBadge = byId<HTMLElement>("proPlanBadge");
const buyProButton = byId<HTMLButtonElement>("buyProButton");
const licenseInput = byId<HTMLTextAreaElement>("licenseInput");
const activateLicenseButton = byId<HTMLButtonElement>("activateLicenseButton");
const deactivateLicenseButton = byId<HTMLButtonElement>("deactivateLicenseButton");
const proStatus = byId<HTMLDivElement>("proStatus");
const supportLine = byId<HTMLParagraphElement>("supportLine");
const supportEmailLink = byId<HTMLAnchorElement>("supportEmailLink");

interface RowState {
  suggestion: Suggestion;
  field: ScannedField;
  checked: boolean;
  value: string;
  status: FillResult | null;
}

const GENERIC_DATE_LABELS = new Set(["month", "year"]);

function suggestionLabels(row: RowState): { title: string; source: string } {
  const pageLabel = row.suggestion.fieldLabel.trim();
  if (GENERIC_DATE_LABELS.has(pageLabel.toLowerCase())) {
    return {
      title: row.suggestion.sourceLabel,
      source: `${pageLabel} label on page`,
    };
  }
  return {
    title: pageLabel || row.suggestion.sourceLabel,
    source: row.suggestion.sourceLabel,
  };
}

function booleanIntent(value: string): string {
  return /^(false|no|0|off|unchecked)$/i.test(value.trim())
    ? "Leave this box unchecked"
    : "Check this box";
}

let profile: Profile = createEmptyProfile();
let activeTabId: number | null = null;
let rows: RowState[] = [];
let scannedFieldCount = 0;
let filling = false;
let statusTimer: number | undefined;
let activeFilter: "all" | "ready" | "attention" = "all";
let stage: "scan" | "review" | "apply" = "scan";
let vaultRecord: VaultRecord | null = null;
let vaultKey: string | null = null;
let appStarted = false;
let onboardingBusy = false;
let memorySessionKey: string | null = null;
const SESSION_KEY_STORAGE = "jobAutofill.vaultKey.v1";
const MAX_IMPORT_BYTES = 256 * 1024;
let entitlement: Entitlement = {
  status: "free",
  isPro: false,
  plan: "free",
  message: "No Pro license is activated.",
};

function setText(element: HTMLElement, value: string): void {
  element.textContent = value;
}

function showStatus(text: string, tone: "info" | "success" | "error" = "info"): void {
  if (statusTimer) window.clearTimeout(statusTimer);
  globalStatus.hidden = false;
  globalStatus.textContent = text;
  globalStatus.classList.toggle("is-error", tone === "error");
  globalStatus.classList.toggle("is-success", tone === "success");
  if (tone !== "error") {
    statusTimer = window.setTimeout(() => {
      globalStatus.hidden = true;
    }, 4500);
  }
}

function hideStatus(): void {
  if (statusTimer) window.clearTimeout(statusTimer);
  globalStatus.hidden = true;
}

function invalidateScan(reason: string): void {
  rows = [];
  scannedFieldCount = 0;
  activeFilter = "all";
  stage = "scan";
  setStage("scan");
  setText(fieldCount, "0 fields");
  setText(atsName, "Page changed");
  renderSuggestions();
  setHint(reason);
}

const STAGES = ["scan", "review", "apply"] as const;

function setStage(next: (typeof STAGES)[number]): void {
  stage = next;
  const current = STAGES.indexOf(next);
  stageRail.querySelectorAll<HTMLElement>(".stage").forEach((item) => {
    const index = STAGES.indexOf((item.dataset.stage ?? "scan") as (typeof STAGES)[number]);
    const active = index === current;
    item.classList.toggle("is-active", active);
    item.classList.toggle("is-done", index < current);
    if (active) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
}

function rowNeedsAttention(row: RowState): boolean {
  if (row.suggestion.sensitive || row.suggestion.hasValue) return true;
  if (row.suggestion.confidence !== "high") return true;
  if (!row.suggestion.selected) return true;
  if (/ambiguous/i.test(row.suggestion.reason)) return true;
  if (
    row.status &&
    row.status.status !== "filled" &&
    row.status.status !== "already-set"
  ) {
    return true;
  }
  return false;
}

function refreshReadiness(): void {
  const total = rows.length;
  const ready = rows.filter((row) => !rowNeedsAttention(row)).length;
  const attempted = rows.filter((row) => row.status);
  let percent = total ? Math.round((ready / total) * 100) : 0;
  let detail = "";
  if (attempted.length) {
    const applied = attempted.filter(
      (row) => row.status?.status === "filled" || row.status?.status === "already-set",
    ).length;
    percent = Math.round((applied / attempted.length) * 100);
    detail = `${applied} of ${attempted.length} applied`;
  } else if (total) {
    detail = `${ready} of ${total} ready to fill`;
  } else if (scannedFieldCount) {
    detail = "No profile matches yet";
  } else {
    detail = "Scan to begin";
  }
  readinessRing.style.setProperty("--progress", `${percent}%`);
  readinessValue.textContent = total || attempted.length ? String(percent) : "–";
  readinessCaption.textContent =
    total || attempted.length ? `${percent}% · ${detail}` : detail;
}

function refreshReviewToolbar(): void {
  if (!rows.length) {
    reviewToolbar.hidden = true;
    return;
  }
  reviewToolbar.hidden = false;
  const attention = rows.filter(rowNeedsAttention).length;
  const ready = rows.length - attention;
  filterAll.textContent = `All · ${rows.length}`;
  filterReady.textContent = `Ready · ${ready}`;
  filterAttention.textContent = `Attention · ${attention}`;
  for (const [filter, button] of [
    ["all", filterAll],
    ["ready", filterReady],
    ["attention", filterAttention],
  ] as const) {
    button.classList.toggle("is-active", activeFilter === filter);
    button.setAttribute("aria-pressed", String(activeFilter === filter));
  }
}

function refreshProfileReadiness(): void {
  const filledChecks = [
    profile.personal.firstName,
    profile.personal.lastName,
    profile.personal.email,
    profile.personal.phone,
    profile.personal.addressLine1,
    profile.personal.city,
    profile.personal.postalCode,
    profile.personal.country,
    profile.workAuthorization.authorized,
    profile.workAuthorization.requiresSponsorship,
  ].filter((value) => value.trim().length > 0).length;
  const checks = [
    ...Array.from({ length: 10 }, (_, index) => index < filledChecks),
    profile.work.some((row) => row.title.trim() && row.company.trim()),
    profile.education.some((row) => row.institution.trim()),
  ];
  const percent = Math.round((checks.filter(Boolean).length / checks.length) * 100);
  profileReadiness.textContent = `${percent}%`;
  profileMeterFill.style.width = `${percent}%`;
}

function setProfileMessage(text: string, error = false): void {
  setText(profileStatus, text);
  profileStatus.style.color = error ? "var(--danger)" : "";
}

function hasChromeStorage(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

function requireChromeStorage(): typeof chrome.storage.local {
  if (!hasChromeStorage()) {
    throw new Error("Chrome extension storage is not available in this context.");
  }
  return chrome.storage.local;
}

async function loadSessionKey(): Promise<string | null> {
  if (chrome.storage.session?.get) {
    const data = await chrome.storage.session.get(SESSION_KEY_STORAGE);
    const key = data[SESSION_KEY_STORAGE];
    if (typeof key === "string" && key.length > 0) return key;
  }
  return memorySessionKey;
}

async function saveSessionKey(key: string): Promise<void> {
  memorySessionKey = key;
  if (chrome.storage.session?.set) {
    await chrome.storage.session.set({ [SESSION_KEY_STORAGE]: key });
  }
}

async function clearSessionKey(): Promise<void> {
  memorySessionKey = null;
  if (chrome.storage.session?.remove) {
    await chrome.storage.session.remove(SESSION_KEY_STORAGE);
  }
}

async function removeLegacyPlaintextProfile(): Promise<void> {
  try {
    window.localStorage.removeItem(LEGACY_PROFILE_STORAGE_KEY);
    window.localStorage.removeItem(PROFILE_STORAGE_KEY);
  } catch {
    // localStorage can be unavailable in hardened browser profiles.
  }
  if (hasChromeStorage()) {
    await chrome.storage.local.remove([
      LEGACY_PROFILE_STORAGE_KEY,
      PROFILE_STORAGE_KEY,
    ]);
  }
}

function readVaultRecord(): VaultRecord | null {
  return vaultRecord;
}

async function loadVaultRecord(): Promise<VaultRecord | null> {
  if (!hasChromeStorage()) return null;
  const data = await chrome.storage.local.get(VAULT_STORAGE_KEY);
  const value: unknown = data[VAULT_STORAGE_KEY];
  return isVaultRecord(value) ? value : null;
}

async function persistProfile(): Promise<void> {
  const currentVault = readVaultRecord();
  if (!currentVault || !vaultKey) throw new Error("Unlock the local vault first.");
  requireChromeStorage();
  profile.updatedAt = new Date().toISOString();
  vaultRecord = await resealVault(
    profile,
    vaultKey,
    currentVault.salt,
    currentVault.iterations,
    currentVault.consentVersion,
  );
  await chrome.storage.local.set({ [VAULT_STORAGE_KEY]: vaultRecord });
}

function showOnboardingError(message: string): void {
  onboardingError.textContent = message;
  onboardingError.hidden = false;
}

function clearOnboardingError(): void {
  onboardingError.textContent = "";
  onboardingError.hidden = true;
}

function showOnboarding(mode: "setup" | "unlock"): void {
  onboardingView.hidden = false;
  appRoot.hidden = true;
  const setup = mode === "setup";
  vaultCreateFields.hidden = !setup;
  vaultUnlockFields.hidden = setup;
  resetVaultButton.hidden = setup;
  vaultSubmitButton.textContent = setup ? "Create encrypted vault" : "Unlock local vault";
  onboardingTitle.textContent = setup
    ? "Your applications stay yours."
    : "Unlock your local vault.";
  onboardingLead.textContent = setup
    ? "Only the form you choose to scan is compared with the profile in this encrypted vault. Your profile is never uploaded to us or to a cloud account."
    : "Enter the passphrase you created for this browser. The passphrase is never stored or sent anywhere.";
  onboardingError.hidden = true;
  vaultForm.reset();
  window.setTimeout(() => {
    (setup ? passphraseInput : unlockPassphrase).focus();
  }, 0);
}

function startApp(initialView: "autofill" | "profile"): void {
  onboardingView.hidden = true;
  appRoot.hidden = false;
  renderProfileForm();
  refreshProfileFootnote();
  if (!appStarted) {
    appStarted = true;
    wireProfileEvents();
    wireAppEvents();
    wireTabGuards();
  }
  showView(initialView);
  if (initialView === "autofill") {
    void scanPage();
  }
}

function refreshProfileFootnote(): void {
  const timestamp = profile.updatedAt ? new Date(profile.updatedAt) : null;
  setText(
    storageFootnote,
    timestamp && !Number.isNaN(timestamp.getTime())
      ? `Last saved in this browser: ${timestamp.toLocaleString()}`
      : "Nothing has been saved in this browser yet.",
  );
}

type ViewName = "autofill" | "profile" | "pro";

function showView(view: ViewName): void {
  const views: Array<{ name: ViewName; tab: HTMLButtonElement; panel: HTMLElement }> = [
    { name: "autofill", tab: autofillTab, panel: autofillView },
    { name: "profile", tab: profileTab, panel: profileView },
    { name: "pro", tab: proTab, panel: proView },
  ];
  for (const entry of views) {
    const active = entry.name === view;
    entry.panel.hidden = !active;
    entry.tab.classList.toggle("is-active", active);
    entry.tab.setAttribute("aria-selected", String(active));
    entry.tab.tabIndex = active ? 0 : -1;
  }
  if (view === "profile") {
    renderProfileForm();
    refreshProfileFootnote();
  } else if (view === "pro") {
    renderProStatus();
  }
}

function setProStatus(text: string, error = false): void {
  proStatus.textContent = text;
  proStatus.hidden = !text;
  proStatus.classList.toggle("is-error", error);
}

function formatLicenseDate(seconds: number): string {
  return new Date(seconds * 1000).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function renderProStatus(): void {
  const active = entitlement.isPro;
  const expired = entitlement.status === "expired";
  proPlanName.textContent = active ? "Pro" : expired ? "Expired" : "Free";
  proPlanBadge.textContent = active ? "PRO" : expired ? "EXPIRED" : "FREE";
  proPlanBadge.classList.toggle("is-pro", active);
  proPlanBadge.classList.toggle("is-expired", expired);
  proPlanDetail.textContent = active
    ? entitlement.expiresAt
      ? `Active until ${formatLicenseDate(entitlement.expiresAt)} · unlimited saved answers`
      : "Active · unlimited saved answers"
    : expired
      ? "Renew with a new license key."
      : "3 saved answers included";
  buyProButton.hidden = !CHECKOUT_URL;
  buyProButton.textContent = active ? "Renew Pro license" : "Get Pro license";
  deactivateLicenseButton.hidden = !active && !expired;
  supportLine.hidden = !SUPPORT_EMAIL;
  if (SUPPORT_EMAIL) {
    supportEmailLink.href = `mailto:${SUPPORT_EMAIL}`;
    supportEmailLink.textContent = SUPPORT_EMAIL;
  }
}

async function refreshEntitlementFromStorage(): Promise<void> {
  if (!hasChromeStorage()) {
    entitlement = {
      status: "free",
      isPro: false,
      plan: "free",
      message: "No Pro license is activated.",
    };
    return;
  }
  try {
    const data = await chrome.storage.local.get(LICENSE_STORAGE_KEY);
    const token = typeof data[LICENSE_STORAGE_KEY] === "string" ? data[LICENSE_STORAGE_KEY] : "";
    entitlement = await verifyLicenseToken(token);
  } catch {
    entitlement = {
      status: "invalid",
      isPro: false,
      plan: "free",
      message: "The local license could not be read.",
    };
  }
  renderProStatus();
}

async function activateLicense(): Promise<void> {
  const token = licenseInput.value.trim();
  if (!token) {
    setProStatus("Paste a Pro license key first.", true);
    return;
  }
  activateLicenseButton.disabled = true;
  try {
    const result = await verifyLicenseToken(token);
    if (!result.isPro) {
      setProStatus(result.message, true);
      return;
    }
    await requireChromeStorage().set({ [LICENSE_STORAGE_KEY]: token });
    entitlement = result;
    licenseInput.value = "";
    setProStatus(result.message);
    renderProStatus();
    if (!profileView.hidden) renderProfileForm();
    if (rows.length) void scanPage();
  } catch (error) {
    setProStatus(
      error instanceof Error ? error.message : "Unable to activate this license.",
      true,
    );
  } finally {
    activateLicenseButton.disabled = false;
  }
}

async function deactivateLicense(): Promise<void> {
  if (
    !window.confirm(
      "Remove the Pro license from this browser? Saved answers beyond the free limit will be ignored until a license is activated again.",
    )
  ) {
    return;
  }
  await requireChromeStorage().remove(LICENSE_STORAGE_KEY);
  entitlement = {
    status: "free",
    isPro: false,
    plan: "free",
    message: "Pro license removed.",
  };
  setProStatus("Pro license removed from this browser.");
  renderProStatus();
  if (!profileView.hidden) renderProfileForm();
  if (rows.length) void scanPage();
}

function makeFieldWrapper(labelText: string, control: HTMLElement, wide = false): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.className = wide ? "field is-wide" : "field";
  const label = document.createElement("label");
  label.htmlFor = control.id;
  label.textContent = labelText;
  wrapper.append(label, control);
  return wrapper;
}

function pathInput(
  labelText: string,
  path: string,
  value: string,
  options: {
    wide?: boolean;
    type?: string;
    placeholder?: string;
    autocomplete?: string;
  } = {},
): HTMLDivElement {
  const input = document.createElement("input");
  input.id = `profile-${path.replace(/[^a-zA-Z0-9]+/g, "-")}`;
  input.type = options.type ?? "text";
  input.value = value;
  input.dataset.path = path;
  if (options.placeholder) input.placeholder = options.placeholder;
  if (options.autocomplete) input.setAttribute("autocomplete", options.autocomplete);
  return makeFieldWrapper(labelText, input, options.wide);
}

function pathTextarea(
  labelText: string,
  path: string,
  value: string,
  placeholder = "",
): HTMLDivElement {
  const area = document.createElement("textarea");
  area.id = `profile-${path.replace(/[^a-zA-Z0-9]+/g, "-")}`;
  area.value = value;
  area.dataset.path = path;
  if (placeholder) area.placeholder = placeholder;
  return makeFieldWrapper(labelText, area, true);
}

function pathSelect(
  labelText: string,
  path: string,
  value: string,
  options: string[],
  wide = false,
): HTMLDivElement {
  const select = document.createElement("select");
  select.id = `profile-${path.replace(/[^a-zA-Z0-9]+/g, "-")}`;
  select.dataset.path = path;
  for (const optionValue of options) {
    const option = document.createElement("option");
    option.value = optionValue;
    option.textContent = optionValue || "Select...";
    select.append(option);
  }
  if (value && !options.includes(value)) {
    const custom = document.createElement("option");
    custom.value = value;
    custom.textContent = value;
    select.append(custom);
  }
  select.value = value;
  return makeFieldWrapper(labelText, select, wide);
}

function arrayInput(
  labelText: string,
  id: string,
  group: "work" | "education",
  index: number,
  key: string,
  value: string,
  options: {
    wide?: boolean;
    placeholder?: string;
    type?: string;
    disabled?: boolean;
  } = {},
): HTMLDivElement {
  const input = document.createElement("input");
  input.id = id;
  input.type = options.type ?? "text";
  input.value = value;
  input.dataset.array = group;
  input.dataset.index = String(index);
  input.dataset.key = key;
  if (options.placeholder) input.placeholder = options.placeholder;
  if (options.disabled) input.disabled = true;
  return makeFieldWrapper(labelText, input, options.wide);
}

function arrayTextarea(
  labelText: string,
  id: string,
  group: "work" | "education",
  index: number,
  key: string,
  value: string,
  placeholder = "",
): HTMLDivElement {
  const area = document.createElement("textarea");
  area.id = id;
  area.value = value;
  area.dataset.array = group;
  area.dataset.index = String(index);
  area.dataset.key = key;
  if (placeholder) area.placeholder = placeholder;
  return makeFieldWrapper(labelText, area, true);
}

function answerInput(
  labelText: string,
  id: string,
  ruleId: string,
  key: "question" | "keywords" | "enabled",
  value: string,
  options: {
    wide?: boolean;
    placeholder?: string;
    type?: string;
    checked?: boolean;
  } = {},
): HTMLDivElement {
  const input = document.createElement("input");
  input.id = id;
  input.type = options.type ?? "text";
  input.value = value;
  input.dataset.answer = ruleId;
  input.dataset.key = key;
  if (options.placeholder) input.placeholder = options.placeholder;
  if (input.type === "checkbox") input.checked = options.checked ?? false;
  return makeFieldWrapper(labelText, input, options.wide);
}

function answerTextarea(
  labelText: string,
  id: string,
  ruleId: string,
  value: string,
): HTMLDivElement {
  const area = document.createElement("textarea");
  area.id = id;
  area.rows = 3;
  area.value = value;
  area.dataset.answer = ruleId;
  area.dataset.key = "answer";
  area.placeholder = "The answer to place on the page";
  return makeFieldWrapper(labelText, area, true);
}

function makeSection(title: string, help = "", progress = ""): {
  section: HTMLElement;
  grid: HTMLDivElement;
  body: HTMLDivElement;
} {
  const section = document.createElement("details");
  section.className = "form-section";
  section.open = true;
  const summary = document.createElement("summary");
  const heading = document.createElement("h2");
  heading.textContent = title;
  summary.append(heading);
  if (progress) {
    const count = document.createElement("span");
    count.className = "section-progress";
    count.textContent = progress;
    summary.append(count);
  }
  section.append(summary);
  const body = document.createElement("div");
  body.className = "section-body";
  section.append(body);
  if (help) {
    const note = document.createElement("p");
    note.className = "section-help";
    note.textContent = help;
    body.append(note);
  }
  const grid = document.createElement("div");
  grid.className = "field-grid";
  body.append(grid);
  return { section, grid, body };
}

function makeEntryCard(title: string, removeAction: string, index: number): {
  card: HTMLDivElement;
  grid: HTMLDivElement;
} {
  const card = document.createElement("div");
  card.className = "entry-card";
  const head = document.createElement("div");
  head.className = "entry-head";
  const heading = document.createElement("strong");
  heading.textContent = title;
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "link-button";
  remove.dataset.action = removeAction;
  remove.dataset.index = String(index);
  remove.textContent = "Remove";
  remove.setAttribute("aria-label", `Remove ${title}`);
  head.append(heading, remove);
  card.append(head);
  const grid = document.createElement("div");
  grid.className = "field-grid";
  card.append(grid);
  return { card, grid };
}

function renderContactSection(): HTMLElement {
  const fields: Array<{
    key: keyof PersonalInfo;
    label: string;
    wide?: boolean;
    type?: string;
    autocomplete?: string;
    placeholder?: string;
  }> = [
    { key: "firstName", label: "First name", autocomplete: "given-name" },
    { key: "middleName", label: "Middle name", autocomplete: "additional-name" },
    { key: "lastName", label: "Last name", autocomplete: "family-name" },
    { key: "preferredName", label: "Preferred name" },
    { key: "email", label: "Email", type: "email", autocomplete: "email" },
    { key: "phone", label: "Phone", type: "tel", autocomplete: "tel" },
    { key: "phoneCountryCode", label: "Phone country code", placeholder: "+1" },
    { key: "linkedin", label: "LinkedIn" },
    { key: "github", label: "GitHub" },
    { key: "website", label: "Website / portfolio" },
    { key: "addressLine1", label: "Address line 1", wide: true, autocomplete: "address-line1" },
    { key: "addressLine2", label: "Address line 2", wide: true, autocomplete: "address-line2" },
    { key: "city", label: "City", autocomplete: "address-level2" },
    { key: "state", label: "State / region", autocomplete: "address-level1" },
    { key: "postalCode", label: "Postal code", autocomplete: "postal-code" },
    { key: "country", label: "Country", autocomplete: "country-name" },
  ];
  const filled = fields.filter((field) => profile.personal[field.key].trim()).length;
  const { section, grid } = makeSection(
    "Identity & contact",
    "Core context used to match contact fields.",
    `${filled}/${fields.length} complete`,
  );
  for (const field of fields) {
    grid.append(
      pathInput(field.label, `personal.${field.key}`, profile.personal[field.key], {
        wide: field.wide,
        type: field.type,
        autocomplete: field.autocomplete,
        placeholder: field.placeholder,
      }),
    );
  }
  return section;
}

function renderAnswerSection(): HTMLElement {
  const activeCount = profile.answers.filter((rule) => rule.enabled).length;
  const progress = entitlement.isPro
    ? `${profile.answers.length} saved · Pro`
    : `${Math.min(profile.answers.length, FREE_ANSWER_RULE_LIMIT)}/${FREE_ANSWER_RULE_LIMIT} free · ${activeCount} active`;
  const { section, body } = makeSection(
    "Saved answers",
    "Add answers to recurring screening questions. The question and keywords are matched only in this browser. Protected legal, EEO, consent and signature fields are never matched.",
    progress,
  );
  profile.answers.forEach((rule, index) => {
    const { card, grid } = makeEntryCard(
      `Saved answer ${index + 1}`,
      "remove-answer",
      index,
    );
    grid.append(
      answerInput(
        "Question on the application",
        `answer-${index}-question`,
        rule.id,
        "question",
        rule.question,
        { wide: true, placeholder: "e.g. How did you hear about us?" },
      ),
      answerInput(
        "Extra keywords (optional, comma-separated)",
        `answer-${index}-keywords`,
        rule.id,
        "keywords",
        rule.keywords,
        { wide: true, placeholder: "e.g. referral source, hear about this role" },
      ),
      answerTextarea("Answer", `answer-${index}-answer`, rule.id, rule.answer),
      answerInput(
        "Use this answer in suggestions",
        `answer-${index}-enabled`,
        rule.id,
        "enabled",
        "",
        { type: "checkbox", checked: rule.enabled, wide: true },
      ),
    );
    body.append(card);
  });
  const add = document.createElement("button");
  add.type = "button";
  add.className = "add-button";
  add.dataset.action = "add-answer";
  const atFreeLimit =
    !entitlement.isPro && profile.answers.length >= FREE_ANSWER_RULE_LIMIT;
  if (atFreeLimit) {
    add.disabled = true;
    add.textContent = "Free limit reached";
    add.title = "Activate Pro to add unlimited saved answers.";
    body.append(add);
    const upgrade = document.createElement("button");
    upgrade.type = "button";
    upgrade.className = "add-button";
    upgrade.dataset.action = "open-pro";
    upgrade.textContent = "Compare Pro";
    body.append(upgrade);
  } else {
    add.textContent = "Add saved answer";
    body.append(add);
  }
  return section;
}

function renderWorkSection(): HTMLElement {
  const { section, grid, body } = makeSection(
    "Experience",
    "Add entries in the same order you want them filled into repeating application sections.",
    `${profile.work.length} entr${profile.work.length === 1 ? "y" : "ies"}`,
  );
  profile.work.forEach((entry, index) => {
    const { card, grid: cardGrid } = makeEntryCard(
      `Experience ${index + 1}`,
      "remove-work",
      index,
    );
    cardGrid.append(
      arrayInput("Job title", `work-${index}-title`, "work", index, "title", entry.title),
      arrayInput("Company", `work-${index}-company`, "work", index, "company", entry.company),
      arrayInput(
        "Location",
        `work-${index}-location`,
        "work",
        index,
        "location",
        entry.location,
        { wide: true },
      ),
      arrayInput(
        "Start month",
        `work-${index}-startMonth`,
        "work",
        index,
        "startMonth",
        entry.startMonth,
        { placeholder: "MM" },
      ),
      arrayInput(
        "Start year",
        `work-${index}-startYear`,
        "work",
        index,
        "startYear",
        entry.startYear,
        { placeholder: "YYYY" },
      ),
      arrayInput(
        "End month",
        `work-${index}-endMonth`,
        "work",
        index,
        "endMonth",
        entry.endMonth,
        { placeholder: "MM", disabled: entry.current },
      ),
      arrayInput(
        "End year",
        `work-${index}-endYear`,
        "work",
        index,
        "endYear",
        entry.endYear,
        { placeholder: "YYYY", disabled: entry.current },
      ),
      arrayTextarea(
        "Description",
        `work-${index}-description`,
        "work",
        index,
        "description",
        entry.description,
        "Responsibilities and achievements from your profile",
      ),
    );
    const currentLabel = document.createElement("label");
    currentLabel.className = "check-row";
    const current = document.createElement("input");
    current.type = "checkbox";
    current.id = `work-${index}-current`;
    current.checked = entry.current;
    current.dataset.array = "work";
    current.dataset.index = String(index);
    current.dataset.key = "current";
    const currentText = document.createElement("span");
    currentText.textContent = "I currently work here";
    currentLabel.append(current, currentText);
    cardGrid.after(currentLabel);
    grid.append(card);
  });
  const add = document.createElement("button");
  add.type = "button";
  add.className = "add-button";
  add.dataset.action = "add-work";
  add.textContent = "Add work experience";
  body.append(add);
  return section;
}

function renderEducationSection(): HTMLElement {
  const { section, grid, body } = makeSection(
    "Education",
    "Use the same order as your resume; matching Workday rows are filled by row number.",
    `${profile.education.length} entr${profile.education.length === 1 ? "y" : "ies"}`,
  );
  profile.education.forEach((entry, index) => {
    const { card, grid: cardGrid } = makeEntryCard(
      `Education ${index + 1}`,
      "remove-education",
      index,
    );
    cardGrid.append(
      arrayInput(
        "School",
        `education-${index}-institution`,
        "education",
        index,
        "institution",
        entry.institution,
        { wide: true },
      ),
      arrayInput("Degree", `education-${index}-degree`, "education", index, "degree", entry.degree),
      arrayInput(
        "Field of study",
        `education-${index}-field`,
        "education",
        index,
        "fieldOfStudy",
        entry.fieldOfStudy,
      ),
      arrayInput(
        "Start year",
        `education-${index}-startYear`,
        "education",
        index,
        "startYear",
        entry.startYear,
        { placeholder: "YYYY" },
      ),
      arrayInput(
        "Graduation year",
        `education-${index}-endYear`,
        "education",
        index,
        "endYear",
        entry.endYear,
        { placeholder: "YYYY" },
      ),
      arrayInput(
        "GPA",
        `education-${index}-gpa`,
        "education",
        index,
        "gpa",
        entry.gpa,
      ),
    );
    grid.append(card);
  });
  const add = document.createElement("button");
  add.type = "button";
  add.className = "add-button";
  add.dataset.action = "add-education";
  add.textContent = "Add education";
  body.append(add);
  return section;
}

function renderProfileForm(): void {
  profileFields.replaceChildren();
  profileFields.append(renderContactSection());

  const authorization = makeSection(
    "Work authorization",
    "These sensitive answers come only from your saved profile. They are never selected automatically in the fill preview.",
    `${[profile.workAuthorization.authorized, profile.workAuthorization.requiresSponsorship].filter(Boolean).length}/2 complete`,
  );
  authorization.grid.append(
    pathSelect(
      "Authorized to work",
      "workAuthorization.authorized",
      profile.workAuthorization.authorized,
      ["", "Yes", "No"],
    ),
    pathSelect(
      "Requires sponsorship",
      "workAuthorization.requiresSponsorship",
      profile.workAuthorization.requiresSponsorship,
      ["", "Yes", "No"],
    ),
  );
  profileFields.append(authorization.section);

  const excluded = document.createElement("div");
  excluded.className = "notice";
  const excludedTitle = document.createElement("strong");
  excludedTitle.textContent = "Voluntary self-identification stays manual. ";
  excluded.append(
    excludedTitle,
    document.createTextNode(
      "This extension does not store or suggest gender, race, veteran, disability or LGBTQ+ answers.",
    ),
  );
  profileFields.append(excluded);
  profileFields.append(renderAnswerSection());
  profileFields.append(renderWorkSection());
  profileFields.append(renderEducationSection());

  const skills = makeSection(
    "Skills & languages",
    "",
    `${[profile.skills, profile.languages].filter(Boolean).length}/2 complete`,
  );
  skills.grid.append(
    pathTextarea("Skills", "skills", profile.skills, "Comma-separated skills"),
    pathTextarea("Languages", "languages", profile.languages, "Comma-separated languages"),
  );
  profileFields.append(skills.section);
  refreshProfileReadiness();
}

function updateProfileFromControl(
  control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): void {
  const answerId = control.dataset.answer;
  if (answerId) {
    const rule = profile.answers.find((item) => item.id === answerId);
    const key = control.dataset.key;
    if (!rule || !key) return;
    if (key === "enabled" && control instanceof HTMLInputElement) {
      rule.enabled = control.checked;
    } else if (key === "question" || key === "keywords" || key === "answer") {
      rule[key] = control.value;
    }
    return;
  }

  const group = control.dataset.array;
  if (group === "work" || group === "education") {
    const index = Number(control.dataset.index);
    const key = control.dataset.key;
    if (!Number.isInteger(index) || !key) return;
    const rows = group === "work" ? profile.work : profile.education;
    const row = rows[index] as unknown as Record<string, string | boolean> | undefined;
    if (!row) return;
    row[key] =
      control instanceof HTMLInputElement && control.type === "checkbox"
        ? control.checked
        : control.value;
    return;
  }

  const path = control.dataset.path;
  if (!path) return;
  const parts = path.split(".");
  let target: Record<string, unknown> = profile as unknown as Record<string, unknown>;
  for (const part of parts.slice(0, -1)) {
    const nested = target[part];
    if (!nested || typeof nested !== "object") return;
    target = nested as Record<string, unknown>;
  }
  const leaf = parts[parts.length - 1];
  if (!leaf) return;
  target[leaf] = control.value;
}

function syncProfileFromForm(): void {
  for (const control of Array.from(
    profileForm.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      "input, textarea, select",
    ),
  )) {
    if (control instanceof HTMLInputElement && control.type === "file") continue;
    updateProfileFromControl(control);
  }
}

function handleProfileControlEvent(event: Event): void {
  const target = event.target;
  if (
    !(target instanceof HTMLInputElement) &&
    !(target instanceof HTMLTextAreaElement) &&
    !(target instanceof HTMLSelectElement)
  ) {
    return;
  }
  updateProfileFromControl(target);
  refreshProfileReadiness();
  if (
    target instanceof HTMLInputElement &&
    target.type === "checkbox" &&
    target.dataset.array === "work" &&
    target.dataset.key === "current"
  ) {
    const card = target.closest(".entry-card");
    card
      ?.querySelectorAll<HTMLInputElement>(
        '[data-key="endMonth"], [data-key="endYear"]',
      )
      .forEach((input) => {
        input.disabled = target.checked;
      });
  }
}

function handleProfileAction(event: Event): void {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-action]") : null;
  if (!target) return;
  const action = target.dataset.action;
  const index = Number(target.dataset.index);
  syncProfileFromForm();
  if (action === "add-work") {
    profile.work.push(emptyWork());
    renderProfileForm();
    return;
  }
  if (action === "add-education") {
    profile.education.push(emptyEducation());
    renderProfileForm();
    return;
  }
  if (action === "add-answer") {
    if (!entitlement.isPro && profile.answers.length >= FREE_ANSWER_RULE_LIMIT) return;
    profile.answers.push(emptyAnswerRule());
    renderProfileForm();
    return;
  }
  if (action === "remove-answer" && Number.isInteger(index)) {
    profile.answers.splice(index, 1);
    renderProfileForm();
    return;
  }
  if (action === "open-pro") {
    showView("pro");
    return;
  }
  if (action === "remove-work" && Number.isInteger(index)) {
    profile.work.splice(index, 1);
    renderProfileForm();
    return;
  }
  if (action === "remove-education" && Number.isInteger(index)) {
    profile.education.splice(index, 1);
    renderProfileForm();
  }
}

async function saveProfile(message: string): Promise<void> {
  await persistProfile();
  refreshProfileFootnote();
  setProfileMessage(message);
  rows = [];
  scannedFieldCount = 0;
  activeFilter = "all";
  setStage("scan");
  renderSuggestions();
  setText(fieldCount, "0 fields");
  setText(atsName, "Profile updated");
  setHint("Profile saved. Open a supported application page and click Scan this page.");
}

function downloadProfile(): void {
  syncProfileFromForm();
  if (
    !window.confirm(
      "Export a plaintext backup? Work-authorization answers are omitted. Anyone who can open the file can read the remaining profile data.",
    )
  ) {
    return;
  }
  const exportProfile: Profile = {
    ...profile,
    workAuthorization: { authorized: "", requiresSponsorship: "" },
  };
  const blob = new Blob([JSON.stringify(exportProfile, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "applylore-profile-export.json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setProfileMessage(
    "Plaintext profile exported without work-authorization answers. Store it securely.",
  );
}

function setHint(text: string): void {
  setText(autofillHint, text);
  autofillHint.hidden = false;
}

function makeChip(text: string, className = ""): HTMLSpanElement {
  const chip = document.createElement("span");
  chip.className = `summary-chip ${className}`.trim();
  chip.textContent = text;
  return chip;
}

function renderSummary(): void {
  fillSummary.replaceChildren();
  if (!rows.length) {
    fillSummary.hidden = true;
    return;
  }
  fillSummary.hidden = false;
  const attempted = rows.filter((row) => row.status);
  if (!attempted.length) {
    const selected = rows.filter((row) => row.checked).length;
    fillSummary.append(
      makeChip(`${rows.length} suggestion${rows.length === 1 ? "" : "s"}`),
      makeChip(`${selected} selected`),
    );
    return;
  }
  const filled = attempted.filter((row) => row.status?.status === "filled").length;
  const already = attempted.filter((row) => row.status?.status === "already-set").length;
  const notApplied = attempted.length - filled - already;
  if (filled) fillSummary.append(makeChip(`${filled} filled`, "is-ok"));
  if (already) fillSummary.append(makeChip(`${already} already set`, "is-ok"));
  if (notApplied) fillSummary.append(makeChip(`${notApplied} need review`, "is-warn"));
}

function refreshAutofillControls(): void {
  const selected = rows.filter((row) => row.checked).length;
  fillButton.disabled = filling || !activeTabId || selected === 0;
  fillButton.textContent = filling
    ? "Filling..."
    : selected
      ? `Fill selected (${selected})`
      : "Fill selected";
  renderSummary();
  refreshReviewToolbar();
  refreshReadiness();
}

function reasonText(row: RowState): string {
  if (!row.status) return row.suggestion.reason;
  switch (row.status.status) {
    case "filled":
      return "Filled on the page. Review the value before submitting.";
    case "already-set":
      return "This field already contained the same value.";
    case "no-option-match":
      return "No matching option was found. Choose it manually.";
    case "stale":
      return "The page changed. Scan again, then retry.";
    case "unsupported":
      return row.status.message || "This control needs manual input.";
    case "error":
      return row.status.message || "Fill failed.";
  }
}

function renderSuggestions(): void {
  const focusId =
    document.activeElement instanceof HTMLElement ? document.activeElement.id : "";
  suggestionsHost.replaceChildren();
  if (!rows.length) {
    refreshAutofillControls();
    return;
  }

  const visibleRows = rows.filter((row) => {
    if (activeFilter === "all") return true;
    const attention = rowNeedsAttention(row);
    return activeFilter === "attention" ? attention : !attention;
  });

  if (!visibleRows.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state filter-empty";
    empty.textContent =
      activeFilter === "attention"
        ? "Nothing needs attention in this review queue."
        : "No ready-to-fill suggestions in this lane.";
    suggestionsHost.append(empty);
  }

  for (const row of visibleRows) {
    const labels = suggestionLabels(row);
    const card = document.createElement("article");
    card.className = "suggestion";
    if (row.checked) card.classList.add("is-checked");
    if (row.suggestion.sensitive) card.classList.add("is-sensitive");
    if (rowNeedsAttention(row)) card.classList.add("is-attention");

    const top = document.createElement("div");
    top.className = "suggestion-top";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.id = `choose-${row.suggestion.ref}`;
    checkbox.checked = row.checked;
    checkbox.setAttribute("aria-label", `Select ${row.suggestion.fieldLabel}`);
    checkbox.addEventListener("change", () => {
      row.checked = checkbox.checked;
      card.classList.toggle("is-checked", row.checked);
      refreshAutofillControls();
    });

    const title = document.createElement("div");
    title.className = "suggestion-title";
    const label = document.createElement("label");
    label.className = "field-label";
    label.htmlFor = checkbox.id;
    label.textContent = labels.title;
    const meta = document.createElement("div");
    meta.className = "field-meta";
    const bars = document.createElement("span");
    bars.className = `confidence-bars is-${row.suggestion.confidence}`;
    bars.setAttribute("aria-hidden", "true");
    bars.append(document.createElement("i"), document.createElement("i"), document.createElement("i"));
    meta.append(
      bars,
      makeTag(labels.source),
      makeTag(
        `${row.suggestion.confidence} match`,
        row.suggestion.confidence === "high"
          ? "is-high"
          : row.suggestion.confidence === "medium"
            ? "is-medium"
            : "",
      ),
    );
    if (row.suggestion.sensitive) {
      meta.append(makeTag("Sensitive - confirm", "is-sensitive"));
    }
    if (row.suggestion.hasValue) {
      meta.append(makeTag("Already has a value", "is-medium"));
    }
    title.append(label, meta);
    top.append(checkbox, title);
    card.append(top);

    if (row.field.kind === "checkbox") {
      const booleanValue = document.createElement("div");
      booleanValue.className = "suggestion-value boolean-value";
      booleanValue.setAttribute("role", "note");
      booleanValue.title =
        "Uncheck the suggestion above to leave this checkbox untouched on the page.";
      const mark = document.createElement("span");
      mark.className = "boolean-mark";
      mark.setAttribute("aria-hidden", "true");
      mark.textContent = "✓";
      booleanValue.append(mark, booleanIntent(row.value));
      card.append(booleanValue);
    } else {
      const multiline =
        row.suggestion.value.length > 90 || row.suggestion.path.endsWith(".description");
      const valueControl = document.createElement(multiline ? "textarea" : "input");
      if (valueControl instanceof HTMLTextAreaElement) {
        valueControl.rows = 2;
      } else {
        valueControl.type = "text";
      }
      valueControl.className = "suggestion-value";
      valueControl.value = row.value;
      valueControl.setAttribute("aria-label", `Value for ${row.suggestion.fieldLabel}`);
      valueControl.addEventListener("input", () => {
        row.value = valueControl.value;
        row.status = null;
        const reason = card.querySelector<HTMLDivElement>(".suggestion-reason");
        if (reason) {
          reason.textContent = row.suggestion.reason;
          reason.classList.remove("is-error", "is-ok");
        }
        refreshAutofillControls();
      });
      card.append(valueControl);
    }

    const reason = document.createElement("div");
    reason.className = "suggestion-reason";
    reason.textContent = reasonText(row);
    if (row.status) {
      const ok = row.status.status === "filled" || row.status.status === "already-set";
      reason.classList.add(ok ? "is-ok" : "is-error");
    }
    card.append(reason);
    suggestionsHost.append(card);
  }
  refreshAutofillControls();
  if (focusId) {
    const target = document.getElementById(focusId);
    if (target instanceof HTMLElement && document.activeElement !== target) {
      target.focus({ preventScroll: true });
    }
  }
}

function makeTag(text: string, className = ""): HTMLSpanElement {
  const tag = document.createElement("span");
  tag.className = `tag ${className}`.trim();
  tag.textContent = text;
  return tag;
}

async function sendToContent<T extends ContentResponse>(
  tabId: number,
  message: ContentRequest,
): Promise<T> {
  return (await chrome.tabs.sendMessage(tabId, message)) as T;
}

async function scanPage(): Promise<void> {
  hideStatus();
  scanButton.disabled = true;
  scanButton.textContent = "Scanning...";
  try {
    const tabId = await currentActiveTabId();
    if (tabId == null) throw new Error("No active browser tab is available.");
    activeTabId = tabId;
    const response = await sendToContent<ContentResponse>(tabId, { type: "SCAN_FIELDS" });
    if (!response.ok) throw new Error(response.error);
    if (!("fields" in response)) throw new Error("Unexpected scan response.");

    scannedFieldCount = response.fields.length;
    setText(fieldCount, `${scannedFieldCount} field${scannedFieldCount === 1 ? "" : "s"}`);
    setText(atsName, response.ats);
    const fieldByRef = new Map(response.fields.map((field) => [field.ref, field]));
    rows = matchFields(profile, response.fields, {
      customAnswerLimit: entitlement.isPro
        ? Number.POSITIVE_INFINITY
        : FREE_ANSWER_RULE_LIMIT,
    }).flatMap((suggestion) => {
      const field = fieldByRef.get(suggestion.ref);
      if (!field) return [];
      return [{
        suggestion,
        field,
        checked: suggestion.selected,
        value: suggestion.value,
        status: null,
      }];
    });
    activeFilter = "all";
    setStage(rows.length ? "review" : "scan");
    renderSuggestions();

    if (!hasUsableProfile(profile)) {
      setHint("Your profile is empty. Open Profile, add your details, then scan again.");
    } else if (!rows.length) {
      setHint(
        `Scanned ${scannedFieldCount} field${scannedFieldCount === 1 ? "" : "s"}, but none matched a saved profile value. Check Profile or fill the page manually.`,
      );
    } else {
      setHint(
        `Review the suggestions and uncheck anything you do not want filled. ${scannedFieldCount - rows.length} scanned field${scannedFieldCount - rows.length === 1 ? "" : "s"} have no automatic suggestion. Press Ctrl/Cmd + Enter to fill selected.`,
      );
    }
  } catch (error) {
    rows = [];
    scannedFieldCount = 0;
    activeFilter = "all";
    setStage("scan");
    setText(fieldCount, "0 fields");
    setText(atsName, "No supported page detected");
    renderSuggestions();
    setHint(
      "Open a Workday, Greenhouse, Lever, or Ashby application page, then click Scan this page. Nothing is filled automatically.",
    );
    if (scanButton.dataset.manual === "true") {
      showStatus(error instanceof Error ? error.message : "Unable to scan this page.", "error");
    }
  } finally {
    scanButton.disabled = false;
    scanButton.textContent = "Scan this page";
    refreshAutofillControls();
  }
}

async function fillSelected(): Promise<void> {
  const selected = rows.filter((row) => row.checked);
  if (!selected.length || filling) return;
  const empty = selected.filter((row) => !row.value.trim());
  if (empty.length) {
    for (const row of empty) {
      row.status = {
        ref: row.suggestion.ref,
        status: "error",
        message: "Enter a value or uncheck this field.",
      };
    }
    renderSuggestions();
    showStatus("Some selected fields are empty. Enter a value or uncheck them.", "error");
    return;
  }
  const chosen = selected;
  const tabId = await currentActiveTabId();
  if (tabId == null || tabId !== activeTabId) {
    invalidateScan("The active tab changed. Scan the current application page again before filling.");
    showStatus("The active tab changed. Scan again before filling.", "error");
    return;
  }
  filling = true;
  refreshAutofillControls();
  try {
    const response = await sendToContent<ContentResponse>(tabId, {
      type: "FILL_FIELDS",
      items: chosen.map((row) => ({ ref: row.suggestion.ref, value: row.value.trim() })),
    });
    if (!response.ok) throw new Error(response.error);
    if (!("results" in response)) throw new Error("Unexpected fill response.");
    const byRef = new Map(response.results.map((result) => [result.ref, result]));
    let filled = 0;
    let already = 0;
    let failed = 0;
    for (const row of chosen) {
      const result = byRef.get(row.suggestion.ref) ?? {
        ref: row.suggestion.ref,
        status: "error" as const,
        message: "No result returned.",
      };
      row.status = result;
      if (result.status === "filled") {
        filled += 1;
        row.checked = false;
      } else if (result.status === "already-set") {
        already += 1;
        row.checked = false;
      } else {
        failed += 1;
      }
    }
    if (filled + already > 0) setStage("apply");
    renderSuggestions();
    showStatus(
      `Filled ${filled}, already set ${already}${failed ? `, ${failed} need review` : ""}.`,
      failed ? "info" : "success",
    );
    setHint(
      "Review the page before continuing. If the page changed, click Scan this page again before filling more fields.",
    );
  } catch (error) {
    for (const row of chosen) {
      row.status = {
        ref: row.suggestion.ref,
        status: "error",
        message: error instanceof Error ? error.message : "Fill failed.",
      };
    }
    renderSuggestions();
    showStatus(error instanceof Error ? error.message : "Fill failed.", "error");
  } finally {
    filling = false;
    refreshAutofillControls();
  }
}

async function currentActiveTabId(): Promise<number | null> {
  if (TEST_HOOKS_ENABLED) {
    const forced = forcedTestTabId();
    if (forced !== null) return forced;
  }
  if (typeof chrome !== "undefined" && chrome.tabs?.query) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    return tab?.id ?? null;
  }
  return null;
}

function wireTabGuards(): void {
  if (TEST_HOOKS_ENABLED) return;
  chrome.tabs?.onActivated?.addListener(({ tabId }) => {
    activeTabId = tabId;
    invalidateScan("The active tab changed. Scan the new application page when you are ready.");
  });
  chrome.tabs?.onUpdated?.addListener((tabId, changeInfo) => {
    if (tabId !== activeTabId) return;
    if (changeInfo.url || changeInfo.status === "loading") {
      invalidateScan("The page navigated. Scan it again before filling.");
    }
  });
  chrome.tabs?.onRemoved?.addListener((tabId) => {
    if (tabId !== activeTabId) return;
    activeTabId = null;
    invalidateScan("The application tab was closed.");
  });
}

function wireProfileEvents(): void {
  profileForm.addEventListener("input", handleProfileControlEvent);
  profileForm.addEventListener("change", handleProfileControlEvent);
  profileForm.addEventListener("click", handleProfileAction);
  profileForm.addEventListener("submit", (event) => {
    event.preventDefault();
    syncProfileFromForm();
    void saveProfile("Profile saved locally.").catch((error: unknown) => {
      setProfileMessage(
        error instanceof Error ? error.message : "Unable to save profile.",
        true,
      );
    });
  });

  exportProfileButton.addEventListener("click", downloadProfile);
  importProfileButton.addEventListener("click", () => importFile.click());
  clearProfileButton.addEventListener("click", () => {
    if (!window.confirm("Remove all saved profile data from this browser?")) return;
    profile = createEmptyProfile();
    renderProfileForm();
    void saveProfile("Profile cleared from this browser.").catch((error: unknown) => {
      setProfileMessage(
        error instanceof Error ? error.message : "Unable to clear profile.",
        true,
      );
    });
  });
  importFile.addEventListener("change", () => {
    const file = importFile.files?.[0];
    importFile.value = "";
    if (!file) return;
    void (async () => {
      try {
        if (file.size > MAX_IMPORT_BYTES) {
          throw new Error("That profile file is larger than 256 KB.");
        }
        if (file.type && !file.type.toLowerCase().includes("json")) {
          throw new Error("Choose a JSON profile file.");
        }
        if (!file.name.toLowerCase().endsWith(".json") && !file.type.toLowerCase().includes("json")) {
          throw new Error("Choose a .json profile file.");
        }
        const raw: unknown = JSON.parse(await file.text());
        if (
          !raw ||
          typeof raw !== "object" ||
          Array.isArray(raw) ||
          (raw as { schemaVersion?: unknown }).schemaVersion !== 2
        ) {
          throw new Error(
            "This is not a compatible version 2 profile export. No data was changed.",
          );
        }
        if (
          !window.confirm(
            "Replace the profile currently stored in your encrypted vault with this imported file?",
          )
        ) {
          return;
        }
        profile = normalizeProfile(raw);
        renderProfileForm();
        await saveProfile("Profile imported and saved locally.");
      } catch (error) {
        setProfileMessage(
          error instanceof Error ? error.message : "Unable to import profile JSON.",
          true,
        );
      }
    })();
  });
}

function wireAppEvents(): void {
  autofillTab.addEventListener("click", () => showView("autofill"));
  profileTab.addEventListener("click", () => showView("profile"));
  proTab.addEventListener("click", () => showView("pro"));
  buyProButton.addEventListener("click", () => {
    if (!CHECKOUT_URL) return;
    window.open(CHECKOUT_URL, "_blank", "noopener,noreferrer");
  });
  activateLicenseButton.addEventListener("click", () => void activateLicense());
  deactivateLicenseButton.addEventListener("click", () => void deactivateLicense());
  const tablist = autofillTab.parentElement;
  tablist?.addEventListener("keydown", (event) => {
    if (!(event instanceof KeyboardEvent)) return;
    const tabs = [autofillTab, profileTab, proTab];
    const current = tabs.findIndex((tab) => tab === document.activeElement);
    if (current < 0) return;
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (current + 1) % tabs.length;
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (current - 1 + tabs.length) % tabs.length;
    }
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    tabs[next]?.focus();
    tabs[next]?.click();
  });
  scanButton.addEventListener("click", () => {
    scanButton.dataset.manual = "true";
    void scanPage();
  });
  fillButton.addEventListener("click", () => void fillSelected());
  for (const [filter, button] of [
    ["all", filterAll],
    ["ready", filterReady],
    ["attention", filterAttention],
  ] as const) {
    button.addEventListener("click", () => {
      activeFilter = filter;
      renderSuggestions();
    });
  }
  selectRecommended.addEventListener("click", () => {
    for (const row of rows) row.checked = row.suggestion.selected;
    renderSuggestions();
  });
  clearSelection.addEventListener("click", () => {
    for (const row of rows) row.checked = false;
    renderSuggestions();
  });
  document.addEventListener("keydown", (event) => {
    if (
      (event.ctrlKey || event.metaKey) &&
      event.key === "Enter" &&
      !autofillView.hidden
    ) {
      event.preventDefault();
      void fillSelected();
    }
  });
}

function wireOnboardingEvents(): void {
  vaultForm.addEventListener("submit", (event) => {
    void submitVault(event);
  });
  resetVaultButton.addEventListener("click", () => {
    void resetLocalVault();
  });
}

async function submitVault(event: Event): Promise<void> {
  event.preventDefault();
  if (onboardingBusy) return;
  clearOnboardingError();
  const setup = !vaultCreateFields.hidden;

  if (setup) {
    if (passphraseInput.value.length < MIN_PASSPHRASE_LENGTH) {
      showOnboardingError(
        `Use at least ${MIN_PASSPHRASE_LENGTH} characters for your vault passphrase.`,
      );
      return;
    }
    if (passphraseInput.value !== passphraseConfirm.value) {
      showOnboardingError("The passphrase confirmation does not match.");
      return;
    }
    if (!consentCheckbox.checked) {
      showOnboardingError(
        "Please confirm the local-processing notice before creating the vault.",
      );
      return;
    }
  } else if (!vaultRecord) {
    showOnboardingError("The local vault is unavailable. Reset it to start again.");
    return;
  } else if (!unlockPassphrase.value) {
    showOnboardingError("Enter your vault passphrase.");
    return;
  }

  onboardingBusy = true;
  vaultSubmitButton.disabled = true;
  try {
    if (setup) {
      const sealed = await createVault(createEmptyProfile(), passphraseInput.value);
      await requireChromeStorage().set({ [VAULT_STORAGE_KEY]: sealed.record });
      vaultRecord = sealed.record;
      vaultKey = sealed.key;
      await saveSessionKey(sealed.key);
      await removeLegacyPlaintextProfile();
      profile = createEmptyProfile();
      passphraseInput.value = "";
      passphraseConfirm.value = "";
      consentCheckbox.checked = false;
      startApp("profile");
    } else {
      const currentVault = vaultRecord;
      if (!currentVault) throw new Error("The local vault is unavailable.");
      const opened = await unlockVault(currentVault, unlockPassphrase.value);
      profile = opened.profile;
      vaultKey = opened.key;
      await saveSessionKey(opened.key);
      unlockPassphrase.value = "";
      startApp("autofill");
    }
  } catch (error) {
    showOnboardingError(
      error instanceof Error ? error.message : "Unable to open the local vault.",
    );
  } finally {
    onboardingBusy = false;
    vaultSubmitButton.disabled = false;
  }
}

async function resetLocalVault(): Promise<void> {
  if (
    !window.confirm(
      "Reset the encrypted local vault? Your profile and passphrase will be permanently removed from this browser.",
    )
  ) {
    return;
  }
  onboardingBusy = true;
  vaultSubmitButton.disabled = true;
  try {
    await requireChromeStorage().remove(VAULT_STORAGE_KEY);
    await removeLegacyPlaintextProfile();
    await clearSessionKey();
    vaultRecord = null;
    vaultKey = null;
    profile = createEmptyProfile();
    showOnboarding("setup");
  } catch (error) {
    showOnboardingError(
      error instanceof Error ? error.message : "Unable to reset the local vault.",
    );
  } finally {
    onboardingBusy = false;
    vaultSubmitButton.disabled = false;
  }
}

async function init(): Promise<void> {
  wireOnboardingEvents();
  await removeLegacyPlaintextProfile();
  await refreshEntitlementFromStorage();
  const record = await loadVaultRecord();
  if (!record) {
    showOnboarding("setup");
    return;
  }
  vaultRecord = record;
  const storedKey = await loadSessionKey();
  if (storedKey) {
    try {
      profile = await openVault(record, storedKey);
      vaultKey = storedKey;
      startApp("autofill");
      return;
    } catch {
      await clearSessionKey();
    }
  }
  showOnboarding("unlock");
}

void init().catch((error: unknown) => {
  showOnboarding("setup");
  showOnboardingError(
    error instanceof Error ? error.message : "Unable to open the encrypted local vault.",
  );
});
