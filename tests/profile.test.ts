import { describe, expect, it } from "vitest";
import {
  createEmptyProfile,
  emptyEducation,
  emptyWork,
  hasUsableProfile,
  normalizeProfile,
} from "../src/shared/profile";
import { sampleProfile } from "./helpers";

describe("profile normalization", () => {
  it("creates a safe empty profile", () => {
    const profile = createEmptyProfile();
    expect(profile.schemaVersion).toBe(1);
    expect(profile.personal.firstName).toBe("");
    expect(profile.work).toEqual([]);
    expect(profile.education).toEqual([]);
    expect(hasUsableProfile(profile)).toBe(false);
  });

  it("normalizes partial imported data and trims strings", () => {
    const profile = normalizeProfile({
      personal: { firstName: "  Ada  ", email: 123 },
      work: [{ title: " Programmer ", current: "true", unknown: "ignored" }],
      education: [{ institution: " University of London ", gpa: 4 }],
      skills: " Analysis, Writing ",
    });
    expect(profile.personal.firstName).toBe("Ada");
    expect(profile.personal.email).toBe("123");
    expect(profile.work[0]?.title).toBe("Programmer");
    expect(profile.work[0]?.current).toBe(true);
    expect(profile.education[0]?.institution).toBe("University of London");
    expect(profile.education[0]?.gpa).toBe("4");
    expect(profile.skills).toBe("Analysis, Writing");
    expect(hasUsableProfile(profile)).toBe(true);
  });

  it("ignores non-array and malformed collection input", () => {
    const profile = normalizeProfile({
      work: "not-an-array",
      education: { nope: true },
      personal: null,
    });
    expect(profile.work).toEqual([]);
    expect(profile.education).toEqual([]);
    expect(profile.personal.firstName).toBe("");
  });

  it("creates unique row identifiers", () => {
    expect(emptyWork().id).not.toBe(emptyWork().id);
    expect(emptyEducation().id).not.toBe(emptyEducation().id);
  });

  it("keeps valid sample data intact", () => {
    const profile = sampleProfile();
    expect(profile.work).toHaveLength(2);
    expect(profile.education).toHaveLength(2);
    expect(profile.work[1]?.current).toBe(true);
  });
});
