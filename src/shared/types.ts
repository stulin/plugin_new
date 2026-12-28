export interface PersonalInfo {
  firstName: string;
  middleName: string;
  lastName: string;
  preferredName: string;
  email: string;
  phone: string;
  phoneCountryCode: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  linkedin: string;
  github: string;
  website: string;
}

export interface WorkAuthorization {
  authorized: string;
  requiresSponsorship: string;
}

export interface SelfIdentification {
  gender: string;
  ethnicity: string;
  veteran: string;
  disability: string;
  lgbtq: string;
}

export interface WorkExperience {
  id: string;
  title: string;
  company: string;
  location: string;
  startMonth: string;
  startYear: string;
  endMonth: string;
  endYear: string;
  current: boolean;
  description: string;
}

export interface Education {
  id: string;
  institution: string;
  degree: string;
  fieldOfStudy: string;
  startYear: string;
  endYear: string;
  gpa: string;
}

export interface Profile {
  schemaVersion: 1;
  personal: PersonalInfo;
  workAuthorization: WorkAuthorization;
  selfIdentification: SelfIdentification;
  work: WorkExperience[];
  education: Education[];
  skills: string;
  languages: string;
  updatedAt: string;
}

export type FieldKind =
  | "text"
  | "textarea"
  | "select"
  | "checkbox"
  | "radio"
  | "contenteditable"
  | "file";

export interface ScannedOption {
  value: string;
  label: string;
}

export interface ScannedField {
  ref: string;
  kind: FieldKind;
  tag: string;
  type: string;
  label: string;
  ariaLabel: string;
  name: string;
  id: string;
  placeholder: string;
  autocomplete: string;
  automationId: string;
  contextHints: string[];
  options: ScannedOption[];
  hasValue: boolean;
  required: boolean;
  rowScope?: string;
}

export interface Suggestion {
  ref: string;
  fieldLabel: string;
  path: string;
  sourceLabel: string;
  value: string;
  score: number;
  confidence: "high" | "medium" | "low";
  sensitive: boolean;
  hasValue: boolean;
  selected: boolean;
  reason: string;
}

export type FillStatus =
  | "filled"
  | "already-set"
  | "no-option-match"
  | "unsupported"
  | "stale"
  | "error";

export interface FillResult {
  ref: string;
  status: FillStatus;
  message?: string;
}

export interface ScanResponse {
  ok: true;
  ats: string;
  fields: ScannedField[];
}

export interface FillResponse {
  ok: true;
  results: FillResult[];
}

export interface ErrorResponse {
  ok: false;
  error: string;
}

export type ContentRequest =
  | { type: "SCAN_FIELDS" }
  | { type: "FILL_FIELDS"; items: Array<{ ref: string; value: string }> };

export type ContentResponse = ScanResponse | FillResponse | ErrorResponse;
