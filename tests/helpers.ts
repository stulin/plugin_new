import { createEmptyProfile, normalizeProfile } from "../src/shared/profile";
import type { Profile, ScannedField } from "../src/shared/types";

export function sampleProfile(overrides: Partial<Profile> = {}): Profile {
  const base = normalizeProfile({
    personal: {
      firstName: "Ada",
      middleName: "",
      lastName: "Lovelace",
      preferredName: "Ada",
      email: "ada@example.com",
      phone: "5550100",
      phoneCountryCode: "+44",
      addressLine1: "12 St James Square",
      addressLine2: "",
      city: "London",
      state: "",
      postalCode: "SW1Y 4LB",
      country: "United Kingdom",
      linkedin: "https://linkedin.com/in/ada",
      github: "https://github.com/ada",
      website: "https://ada.example.com",
    },
    workAuthorization: {
      authorized: "Yes",
      requiresSponsorship: "No",
    },
    selfIdentification: {
      gender: "Decline to self identify",
      ethnicity: "Two or more races",
      veteran: "I am not a protected veteran",
      disability: "No, I do not have a disability",
      lgbtq: "No",
    },
    work: [
      {
        id: "work-1",
        title: "Lead Programmer",
        company: "Analytical Engines",
        location: "London",
        startMonth: "06",
        startYear: "1842",
        endMonth: "03",
        endYear: "1843",
        current: false,
        description: "Wrote notes on the analytical engine.",
      },
      {
        id: "work-2",
        title: "Research Assistant",
        company: "Royal Observatory",
        location: "London",
        startMonth: "01",
        startYear: "1840",
        endMonth: "",
        endYear: "",
        current: true,
        description: "Supported astronomical calculations.",
      },
    ],
    education: [
      {
        id: "edu-1",
        institution: "University of London",
        degree: "Master's",
        fieldOfStudy: "Mathematics",
        startYear: "1837",
        endYear: "1840",
        gpa: "4.0",
      },
      {
        id: "edu-2",
        institution: "Tutor Academy",
        degree: "Bachelor's",
        fieldOfStudy: "Science",
        startYear: "1833",
        endYear: "1837",
        gpa: "3.9",
      },
    ],
    skills: "Mathematics, Analysis, Writing",
    languages: "English, French",
  });
  return { ...base, ...overrides };
}

export function blankProfile(): Profile {
  return createEmptyProfile();
}

export function scannedField(overrides: Partial<ScannedField> & { ref: string }): ScannedField {
  return {
    kind: "text",
    tag: "input",
    type: "text",
    label: "",
    ariaLabel: "",
    name: "",
    id: "",
    placeholder: "",
    autocomplete: "",
    automationId: "",
    contextHints: [],
    options: [],
    hasValue: false,
    required: false,
    ...overrides,
  };
}
