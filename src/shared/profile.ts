import type {
  AnswerRule,
  Education,
  Profile,
  WorkExperience,
} from "./types";

export const PROFILE_STORAGE_KEY = "jobAutofill.profile.v2";
export const LEGACY_PROFILE_STORAGE_KEY = "jobAutofill.profile.v1";

export function makeId(prefix: string): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi && typeof cryptoApi.randomUUID === "function") {
    return `${prefix}-${cryptoApi.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function emptyWork(): WorkExperience {
  return {
    id: makeId("work"),
    title: "",
    company: "",
    location: "",
    startMonth: "",
    startYear: "",
    endMonth: "",
    endYear: "",
    current: false,
    description: "",
  };
}

export function emptyEducation(): Education {
  return {
    id: makeId("edu"),
    institution: "",
    degree: "",
    fieldOfStudy: "",
    startYear: "",
    endYear: "",
    gpa: "",
  };
}

export function emptyAnswerRule(): AnswerRule {
  return {
    id: makeId("answer"),
    question: "",
    keywords: "",
    answer: "",
    enabled: true,
  };
}

export function createEmptyProfile(): Profile {
  return {
    schemaVersion: 2,
    personal: {
      firstName: "",
      middleName: "",
      lastName: "",
      preferredName: "",
      email: "",
      phone: "",
      phoneCountryCode: "",
      addressLine1: "",
      addressLine2: "",
      city: "",
      state: "",
      postalCode: "",
      country: "",
      linkedin: "",
      github: "",
      website: "",
    },
    workAuthorization: {
      authorized: "",
      requiresSponsorship: "",
    },
    work: [],
    education: [],
    answers: [],
    skills: "",
    languages: "",
    updatedAt: new Date().toISOString(),
  };
}

function text(value: unknown, maxLength = 500): string {
  const source =
    typeof value === "string" ? value : value == null ? "" : String(value);
  return source
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .trim()
    .slice(0, maxLength);
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function normalizeProfile(raw: unknown): Profile {
  const value = object(raw);
  const base = createEmptyProfile();
  const personal = object(value.personal);
  const workAuthorization = object(value.workAuthorization);

  const personalKeys = Object.keys(base.personal) as Array<keyof typeof base.personal>;
  for (const key of personalKeys) {
    base.personal[key] = text(personal[key]);
  }

  const authKeys = Object.keys(base.workAuthorization) as Array<
    keyof typeof base.workAuthorization
  >;
  for (const key of authKeys) {
    base.workAuthorization[key] = text(workAuthorization[key]);
  }

  base.work = list(value.work).slice(0, 50).map((entry) => {
    const row = object(entry);
    const fallback = emptyWork();
    return {
      id: text(row.id, 100) || fallback.id,
      title: text(row.title),
      company: text(row.company),
      location: text(row.location),
      startMonth: text(row.startMonth),
      startYear: text(row.startYear),
      endMonth: text(row.endMonth),
      endYear: text(row.endYear),
      current: row.current === true || row.current === "true",
      description: text(row.description, 4000),
    };
  });

  base.education = list(value.education).slice(0, 50).map((entry) => {
    const row = object(entry);
    const fallback = emptyEducation();
    return {
      id: text(row.id, 100) || fallback.id,
      institution: text(row.institution),
      degree: text(row.degree),
      fieldOfStudy: text(row.fieldOfStudy),
      startYear: text(row.startYear),
      endYear: text(row.endYear),
      gpa: text(row.gpa),
    };
  });

  base.answers = list(value.answers)
    .slice(0, 50)
    .map((entry) => {
      const row = object(entry);
      const fallback = emptyAnswerRule();
      return {
        id: text(row.id, 100) || fallback.id,
        question: text(row.question, 300),
        keywords: text(row.keywords, 600),
        answer: text(row.answer, 4000),
        enabled: row.enabled !== false,
      };
    })
    .filter((rule) => rule.question.trim().length > 0);

  base.skills = text(value.skills, 2000);
  base.languages = text(value.languages, 2000);
  base.updatedAt = text(value.updatedAt) || base.updatedAt;
  return base;
}

export function hasUsableProfile(profile: Profile): boolean {
  if (Object.values(profile.personal).some((value) => value.length > 0)) return true;
  if (Object.values(profile.workAuthorization).some((value) => value.length > 0)) return true;
  if (profile.work.length > 0 || profile.education.length > 0) return true;
  if (profile.answers.some((rule) => rule.answer.trim().length > 0)) return true;
  return Boolean(profile.skills || profile.languages);
}
