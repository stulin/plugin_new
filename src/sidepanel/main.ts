import {
  createEmptyProfile,
  emptyEducation,
  emptyWork,
  hasUsableProfile,
  normalizeProfile,
  PROFILE_STORAGE_KEY,
} from "../shared/profile";
import { matchFields } from "../shared/matcher";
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

function byId<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing UI element: ${id}`);
  return node as T;
}

const autofillTab = byId<HTMLButtonElement>("autofillTab");
const profileTab = byId<HTMLButtonElement>("profileTab");
const autofillView = byId<HTMLElement>("autofillView");
const profileView = byId<HTMLElement>("profileView");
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
  if (attempted.length) {
    const applied = attempted.filter(
      (row) => row.status?.status === "filled" || row.status?.status === "already-set",
    ).length;
    percent = Math.round((applied / attempted.length) * 100);
    readinessCaption.textContent = `${applied} of ${attempted.length} applied`;
  } else if (total) {
    readinessCaption.textContent = `${ready} of ${total} ready to fill`;
  } else if (scannedFieldCount) {
    readinessCaption.textContent = "No profile matches yet";
  } else {
    readinessCaption.textContent = "Scan to begin";
  }
  readinessRing.style.setProperty("--progress", `${percent}%`);
  readinessValue.textContent = total || attempted.length ? String(percent) : "–";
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

async function readStoredProfile(): Promise<Profile> {
  try {
    if (hasChromeStorage()) {
      const data = await chrome.storage.local.get(PROFILE_STORAGE_KEY);
      return normalizeProfile(data[PROFILE_STORAGE_KEY]);
    }
    const local = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    return normalizeProfile(local ? JSON.parse(local) : undefined);
  } catch {
    return createEmptyProfile();
  }
}

async function persistProfile(): Promise<void> {
  profile.updatedAt = new Date().toISOString();
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [PROFILE_STORAGE_KEY]: profile });
  } else {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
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

function showView(view: "autofill" | "profile"): void {
  const showProfile = view === "profile";
  autofillView.hidden = showProfile;
  profileView.hidden = !showProfile;
  autofillTab.classList.toggle("is-active", !showProfile);
  profileTab.classList.toggle("is-active", showProfile);
  autofillTab.setAttribute("aria-selected", String(!showProfile));
  profileTab.setAttribute("aria-selected", String(showProfile));
  if (showProfile) {
    renderProfileForm();
    refreshProfileFootnote();
  }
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

  const selfId = makeSection(
    "Voluntary self-identification",
    "Optional. Enter the exact wording you want used; leave a field blank to leave it manual.",
    `${Object.values(profile.selfIdentification).filter(Boolean).length}/5 answered`,
  );
  const selfIdFields: Array<{ key: keyof Profile["selfIdentification"]; label: string }> = [
    { key: "gender", label: "Gender" },
    { key: "ethnicity", label: "Ethnicity / race" },
    { key: "veteran", label: "Veteran status" },
    { key: "disability", label: "Disability status" },
    { key: "lgbtq", label: "LGBTQ+" },
  ];
  for (const field of selfIdFields) {
    selfId.grid.append(
      pathInput(
        field.label,
        `selfIdentification.${field.key}`,
        profile.selfIdentification[field.key],
        { placeholder: "Exact answer or leave blank" },
      ),
    );
  }
  profileFields.append(selfId.section);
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
  const blob = new Blob([JSON.stringify(profile, null, 2)], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "job-autofill-profile.json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  setProfileMessage("Profile JSON exported.");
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
}

function makeTag(text: string, className = ""): HTMLSpanElement {
  const tag = document.createElement("span");
  tag.className = `tag ${className}`.trim();
  tag.textContent = text;
  return tag;
}

async function sendToContent<T extends ContentResponse>(message: ContentRequest): Promise<T> {
  if (activeTabId == null) throw new Error("No active tab is available.");
  return (await chrome.tabs.sendMessage(activeTabId, message)) as T;
}

async function scanPage(): Promise<void> {
  hideStatus();
  scanButton.disabled = true;
  scanButton.textContent = "Scanning...";
  try {
    const response = await sendToContent<ContentResponse>({ type: "SCAN_FIELDS" });
    if (!response.ok) throw new Error(response.error);
    if (!("fields" in response)) throw new Error("Unexpected scan response.");

    scannedFieldCount = response.fields.length;
    setText(fieldCount, `${scannedFieldCount} field${scannedFieldCount === 1 ? "" : "s"}`);
    setText(atsName, response.ats);
    const fieldByRef = new Map(response.fields.map((field) => [field.ref, field]));
    rows = matchFields(profile, response.fields).flatMap((suggestion) => {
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
  filling = true;
  refreshAutofillControls();
  try {
    const response = await sendToContent<ContentResponse>({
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

async function resolveActiveTab(): Promise<void> {
  const forced = new URLSearchParams(window.location.search).get("tab");
  if (forced && Number.isFinite(Number(forced))) {
    activeTabId = Number(forced);
    return;
  }
  if (typeof chrome !== "undefined" && chrome.tabs?.query) {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    activeTabId = tab?.id ?? null;
  }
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
        const raw: unknown = JSON.parse(await file.text());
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

async function init(): Promise<void> {
  profile = await readStoredProfile();
  renderProfileForm();
  refreshProfileFootnote();
  wireProfileEvents();

  autofillTab.addEventListener("click", () => showView("autofill"));
  profileTab.addEventListener("click", () => showView("profile"));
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

  await resolveActiveTab();
  await scanPage();
  delete scanButton.dataset.manual;
}

void init().catch((error: unknown) => {
  showStatus(error instanceof Error ? error.message : "Unable to start Job Autofill.", "error");
  setHint("Reload the side panel or reopen this page.");
});
