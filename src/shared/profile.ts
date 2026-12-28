import type {
  Education,
  Profile,
  WorkExperience,
} from "./types";

export const PROFILE_STORAGE_KEY = "jobAutofill.profile.v1";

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

export function createEmptyProfile(): Profile {
  return {
    schemaVersion: 1,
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
    selfIdentification: {
      gender: "",
      ethnicity: "",
      veteran: "",
      disability: "",
      lgbtq: "",
    },
    work: [],
    education: [],
    skills: "",
    languages: "",
    updatedAt: new Date().toISOString(),
  };
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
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
  const selfIdentification = object(value.selfIdentification);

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

  const selfKeys = Object.keys(base.selfIdentification) as Array<
    keyof typeof base.selfIdentification
  >;
  for (const key of selfKeys) {
    base.selfIdentification[key] = text(selfIdentification[key]);
  }

  base.work = list(value.work).map((entry) => {
    const row = object(entry);
    const fallback = emptyWork();
    return {
      id: text(row.id) || fallback.id,
      title: text(row.title),
      company: text(row.company),
      location: text(row.location),
      startMonth: text(row.startMonth),
      startYear: text(row.startYear),
      endMonth: text(row.endMonth),
      endYear: text(row.endYear),
      current: row.current === true || row.current === "true",
      description: text(row.description),
    };
  });

  base.education = list(value.education).map((entry) => {
    const row = object(entry);
    const fallback = emptyEducation();
    return {
      id: text(row.id) || fallback.id,
      institution: text(row.institution),
      degree: text(row.degree),
      fieldOfStudy: text(row.fieldOfStudy),
      startYear: text(row.startYear),
      endYear: text(row.endYear),
      gpa: text(row.gpa),
    };
  });

  base.skills = text(value.skills);
  base.languages = text(value.languages);
  base.updatedAt = text(value.updatedAt) || base.updatedAt;
  return base;
}

export function hasUsableProfile(profile: Profile): boolean {
  if (Object.values(profile.personal).some((value) => value.length > 0)) return true;
  if (Object.values(profile.workAuthorization).some((value) => value.length > 0)) return true;
  if (Object.values(profile.selfIdentification).some((value) => value.length > 0)) return true;
  if (profile.work.length > 0 || profile.education.length > 0) return true;
  return Boolean(profile.skills || profile.languages);
}
