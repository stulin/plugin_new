import type { Profile, ScannedField, Suggestion } from "./types";

export interface CandidateEntry {
  path: string;
  label: string;
  value: string;
  aliases: string[];
  autocomplete?: string[];
  sensitive?: boolean;
  rowScope?: string;
}

interface Signal {
  text: string;
  weight: number;
}

const MATCH_THRESHOLD = 68;
const HIGH_CONFIDENCE = 95;
const MEDIUM_CONFIDENCE = 78;

export function normalizeText(value: unknown): string {
  const source = String(value ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
    .toLowerCase();
  return (source.match(/[\p{L}\p{N}]+/gu) ?? []).join(" ");
}

function tokens(value: string): string[] {
  return value ? value.split(" ").filter(Boolean) : [];
}

function unique(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function add(
  out: CandidateEntry[],
  path: string,
  label: string,
  value: unknown,
  aliases: string[],
  extra: Partial<CandidateEntry> = {},
): void {
  const next = clean(value);
  if (!next) return;
  out.push({ path, label, value: next, aliases, ...extra });
}

export function buildCandidateEntries(profile: Profile): CandidateEntry[] {
  const out: CandidateEntry[] = [];

  add(out, "personal.firstName", "First name", profile.personal.firstName, [
    "first name", "given name", "legal first name", "first name s",
  ], { autocomplete: ["given-name"] });
  add(out, "personal.middleName", "Middle name", profile.personal.middleName, [
    "middle name", "middle initial", "additional name",
  ], { autocomplete: ["additional-name"] });
  add(out, "personal.lastName", "Last name", profile.personal.lastName, [
    "last name", "family name", "surname", "legal last name",
  ], { autocomplete: ["family-name"] });
  add(out, "personal.preferredName", "Preferred name", profile.personal.preferredName, [
    "preferred name", "preferred first name", "nickname", "chosen name",
  ]);

  const fullName = [profile.personal.firstName, profile.personal.middleName, profile.personal.lastName]
    .filter(Boolean)
    .join(" ");
  add(out, "personal.fullName", "Full name", fullName, [
    "full name", "full legal name", "your full name",
  ], { autocomplete: ["name"] });

  add(out, "personal.email", "Email", profile.personal.email, [
    "email", "email address", "e mail", "electronic mail",
  ], { autocomplete: ["email"] });
  add(out, "personal.phone", "Phone", profile.personal.phone, [
    "phone", "phone number", "mobile phone", "mobile number", "cell phone", "telephone",
  ], { autocomplete: ["tel", "tel-national"] });
  add(out, "personal.phoneCountryCode", "Phone country code", profile.personal.phoneCountryCode, [
    "phone country code", "country phone code", "dial code", "country code",
  ]);
  add(out, "personal.addressLine1", "Address", profile.personal.addressLine1, [
    "address line 1", "address line1", "street address", "address 1", "mailing address", "home address",
  ], { autocomplete: ["address-line1", "street-address"] });
  add(out, "personal.addressLine2", "Address line 2", profile.personal.addressLine2, [
    "address line 2", "address line2", "apartment", "apartment suite", "suite unit",
  ], { autocomplete: ["address-line2"] });
  add(out, "personal.city", "City", profile.personal.city, [
    "city", "city town", "locality",
  ], { autocomplete: ["address-level2"] });
  add(out, "personal.state", "State / region", profile.personal.state, [
    "state", "state province", "state or province", "province", "region",
  ], { autocomplete: ["address-level1"] });
  add(out, "personal.postalCode", "Postal code", profile.personal.postalCode, [
    "postal code", "zip code", "zip", "postcode", "postal",
  ], { autocomplete: ["postal-code"] });
  add(out, "personal.country", "Country", profile.personal.country, [
    "country", "country region", "country name", "country of residence",
  ], { autocomplete: ["country", "country-name"] });
  add(out, "personal.linkedin", "LinkedIn", profile.personal.linkedin, [
    "linkedin", "linked in", "linkedin profile", "linked in profile",
    "linkedin url", "linked in url", "linkedin profile url", "linked in profile url",
  ]);
  add(out, "personal.github", "GitHub", profile.personal.github, [
    "github", "git hub", "github profile", "git hub profile",
    "github url", "git hub url", "github profile url", "git hub profile url",
  ]);
  add(out, "personal.website", "Website / portfolio", profile.personal.website, [
    "website", "website url", "portfolio", "portfolio url", "personal website", "personal site",
  ]);

  add(out, "workAuthorization.authorized", "Work authorization", profile.workAuthorization.authorized, [
    "legally authorized to work", "authorized to work", "work authorization",
    "authorization to work", "eligible to work", "work eligibility",
  ], { sensitive: true });
  add(out, "workAuthorization.requiresSponsorship", "Sponsorship required", profile.workAuthorization.requiresSponsorship, [
    "requires sponsorship", "require sponsorship", "require visa sponsorship",
    "will you require sponsorship", "sponsorship required", "need sponsorship",
  ], { sensitive: true });
  add(out, "selfIdentification.gender", "Gender", profile.selfIdentification.gender, [
    "gender", "sex", "gender identity",
  ], { sensitive: true });
  add(out, "selfIdentification.ethnicity", "Ethnicity / race", profile.selfIdentification.ethnicity, [
    "ethnicity", "race", "race ethnicity", "ethnic background",
  ], { sensitive: true });
  add(out, "selfIdentification.veteran", "Veteran status", profile.selfIdentification.veteran, [
    "veteran", "veteran status", "protected veteran", "protected veteran status",
  ], { sensitive: true });
  add(out, "selfIdentification.disability", "Disability status", profile.selfIdentification.disability, [
    "disability", "disability status", "disability self identification",
  ], { sensitive: true });
  add(out, "selfIdentification.lgbtq", "LGBTQ+", profile.selfIdentification.lgbtq, [
    "lgbtq", "lgbt", "lgbtqia", "sexual orientation",
  ], { sensitive: true });

  add(out, "skills", "Skills", profile.skills, ["skills", "key skills", "skill set"]);
  add(out, "languages", "Languages", profile.languages, [
    "languages", "language", "languages spoken",
  ]);

  profile.work.forEach((row, index) => {
    const rowScope = `work[${index}]`;
    const base = `work[${index}]`;
    add(out, `${base}.title`, `Job title #${index + 1}`, row.title, [
      "job title", "position", "position title", "role title", "title",
    ], { rowScope });
    add(out, `${base}.company`, `Company #${index + 1}`, row.company, [
      "company", "company name", "employer", "employer name", "organization",
    ], { rowScope });
    add(out, `${base}.location`, `Work location #${index + 1}`, row.location, [
      "location", "job location", "work location", "city",
    ], { rowScope });
    add(out, `${base}.startMonth`, `Work start month #${index + 1}`, row.startMonth, [
      "start month", "from month", "start date month",
    ], { rowScope });
    add(out, `${base}.startYear`, `Work start year #${index + 1}`, row.startYear, [
      "start year", "from year", "start date year",
    ], { rowScope });
    add(out, `${base}.endMonth`, `Work end month #${index + 1}`, row.endMonth, [
      "end month", "to month", "end date month",
    ], { rowScope });
    add(out, `${base}.endYear`, `Work end year #${index + 1}`, row.endYear, [
      "end year", "to year", "end date year", "completion year",
    ], { rowScope });
    if (row.current) {
      add(out, `${base}.current`, `Currently work here #${index + 1}`, "true", [
        "i currently work here", "currently work here", "currently employed",
        "current position", "current role",
      ], { rowScope });
    }
    add(out, `${base}.description`, `Work description #${index + 1}`, row.description, [
      "role description", "job description", "description", "responsibilities", "duties",
    ], { rowScope });
  });

  profile.education.forEach((row, index) => {
    const rowScope = `education[${index}]`;
    const base = `education[${index}]`;
    add(out, `${base}.institution`, `School #${index + 1}`, row.institution, [
      "school", "school name", "university", "college", "institution", "institution name",
    ], { rowScope });
    add(out, `${base}.degree`, `Degree #${index + 1}`, row.degree, [
      "degree", "degree type", "degree name", "qualification", "education level",
    ], { rowScope });
    add(out, `${base}.fieldOfStudy`, `Field of study #${index + 1}`, row.fieldOfStudy, [
      "field of study", "major", "area of study", "discipline", "subject",
    ], { rowScope });
    add(out, `${base}.startYear`, `Education start year #${index + 1}`, row.startYear, [
      "start year", "from year", "start date year", "first year",
    ], { rowScope });
    add(out, `${base}.endYear`, `Education end year #${index + 1}`, row.endYear, [
      "end year", "to year", "end date year", "graduation year", "completion year", "last year",
    ], { rowScope });
    add(out, `${base}.gpa`, `GPA #${index + 1}`, row.gpa, [
      "gpa", "grade average", "grade point average", "cumulative gpa",
    ], { rowScope });
  });

  return out;
}

function fieldSignals(field: ScannedField): Signal[] {
  const signals: Signal[] = [];
  const addSignal = (text: string, weight: number) => {
    if (clean(text)) signals.push({ text, weight });
  };

  for (const value of field.autocomplete.split(/\s+/)) {
    addSignal(value, 130);
  }
  addSignal(field.automationId, 112);
  addSignal(field.name, 108);
  addSignal(field.id, 108);
  addSignal(field.label, 104);
  addSignal(field.ariaLabel, 104);
  addSignal(field.placeholder, 96);
  addSignal(
    [field.label, field.ariaLabel, field.placeholder, ...field.contextHints]
      .filter(Boolean)
      .join(" "),
    98,
  );
  for (const hint of field.contextHints) addSignal(hint, 58);
  return signals;
}

function matchQuality(signalNormalized: string, aliasNormalized: string): number {
  if (!signalNormalized || !aliasNormalized) return 0;
  if (signalNormalized === aliasNormalized) return 1;
  if (` ${signalNormalized} `.includes(` ${aliasNormalized} `)) return 0.96;

  const signalTokens = tokens(signalNormalized);
  const aliasTokens = tokens(aliasNormalized);
  const signalSet = new Set(signalTokens);
  const aliasSet = new Set(aliasTokens);
  const aliasCovered = aliasTokens.every((token) => signalSet.has(token));
  if (aliasCovered) return 0.93;

  const overlap = aliasTokens.filter((token) => signalSet.has(token)).length;
  const coverage = overlap / Math.max(aliasTokens.length, 1);
  const firstAliasToken = aliasTokens[0];
  if (
    aliasTokens.length >= 2 &&
    firstAliasToken &&
    signalSet.has(firstAliasToken) &&
    coverage >= 0.66
  ) {
    return 0.64 + coverage * 0.12;
  }

  if (
    signalTokens.length >= 2 &&
    signalTokens.every((token) => aliasSet.has(token))
  ) {
    return 0.7;
  }
  return 0;
}

export function scoreCandidate(
  field: ScannedField,
  entry: CandidateEntry,
): { score: number; reason: string } {
  const signals = fieldSignals(field);
  const autocompleteValues = new Set(entry.autocomplete ?? []);
  let best = 0;
  let reason = "";

  for (const alias of entry.aliases) {
    const aliasNormalized = normalizeText(alias);
    if (!aliasNormalized) continue;
    for (const signal of signals) {
      const normalized = normalizeText(signal.text);
      const quality = matchQuality(normalized, aliasNormalized);
      if (!quality) continue;
      let score = signal.weight * quality;
      if (signal.weight === 130 && !autocompleteValues.has(alias)) score *= 0.72;
      if (score > best) {
        best = score;
        reason = signal.weight >= 104 ? "label/attribute match" : "context match";
      }
    }
  }
  return { score: Math.round(best), reason };
}

export function matchFields(profile: Profile, fields: ScannedField[]): Suggestion[] {
  const entries = buildCandidateEntries(profile);
  const suggestions: Suggestion[] = [];

  for (const field of fields) {
    const scoped = entries.filter((entry) =>
      field.rowScope ? entry.rowScope === field.rowScope : !entry.rowScope,
    );
    const ranked = scoped
      .map((entry) => ({ entry, ...scoreCandidate(field, entry) }))
      .filter((item) => item.score >= MATCH_THRESHOLD)
      .sort((a, b) => b.score - a.score || a.entry.path.localeCompare(b.entry.path));

    const best = ranked[0];
    if (!best) continue;
    const second = ranked.find((item) => item.entry.path !== best.entry.path);
    const margin = second ? best.score - second.score : 100;
    const confidence: Suggestion["confidence"] =
      best.score >= HIGH_CONFIDENCE && margin >= 6
        ? "high"
        : best.score >= MEDIUM_CONFIDENCE
          ? "medium"
          : "low";
    const sensitive = best.entry.sensitive === true;
    const lowMargin = margin < 8;
    const selected =
      confidence === "high" &&
      !sensitive &&
      !field.hasValue &&
      !lowMargin;

    suggestions.push({
      ref: field.ref,
      fieldLabel: field.label || field.ariaLabel || field.placeholder || field.name || field.automationId || "Unnamed field",
      path: best.entry.path,
      sourceLabel: best.entry.label,
      value: best.entry.value,
      score: best.score,
      confidence,
      sensitive,
      hasValue: field.hasValue,
      selected,
      reason: lowMargin
        ? "Ambiguous match"
        : sensitive
          ? "Sensitive field: confirm from your profile"
          : field.hasValue
            ? "Field already has a value"
            : best.reason,
    });
  }

  return suggestions;
}

export function profileHasAnswer(profile: Profile, path: string): boolean {
  return buildCandidateEntries(profile).some((entry) => entry.path === path);
}

export function profileAnswer(profile: Profile, path: string): string | undefined {
  return buildCandidateEntries(profile).find((entry) => entry.path === path)?.value;
}

export function fieldNeedsManualReview(
  field: ScannedField,
  suggestions: Suggestion[],
): boolean {
  if (suggestions.some((item) => item.ref === field.ref)) return false;
  return field.kind !== "file";
}
