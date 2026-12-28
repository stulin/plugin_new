import { describe, expect, it } from "vitest";
import {
  matchFields,
  normalizeText,
  scoreCandidate,
} from "../src/shared/matcher";
import { blankProfile, sampleProfile, scannedField } from "./helpers";

describe("field matcher", () => {
  it("normalizes camelCase, punctuation, accents and Unicode text", () => {
    expect(normalizeText("formField-legalName--firstName")).toBe(
      "form field legal name first name",
    );
    expect(normalizeText("  E-mail: Ada@Example.com ")).toBe("e mail ada example com");
    expect(normalizeText("姓名")).toBe("姓名");
  });

  it("matches common contact fields with high confidence and marks them selected", () => {
    const fields = [
      scannedField({ ref: "1", label: "First Name", automationId: "formField-legalName--firstName" }),
      scannedField({ ref: "2", label: "Email Address", name: "email" }),
      scannedField({ ref: "3", label: "Phone Number", autocomplete: "tel" }),
      scannedField({ ref: "4", label: "LinkedIn Profile URL" }),
    ];
    const suggestions = matchFields(sampleProfile(), fields);
    expect(suggestions.map((item) => item.path)).toEqual([
      "personal.firstName",
      "personal.email",
      "personal.phone",
      "personal.linkedin",
    ]);
    expect(suggestions.every((item) => item.confidence === "high")).toBe(true);
    expect(suggestions.every((item) => item.selected)).toBe(true);
  });

  it("does not misclassify an email address as a postal address", () => {
    const fields = [scannedField({ ref: "1", label: "Email Address" })];
    const [suggestion] = matchFields(sampleProfile(), fields);
    expect(suggestion?.path).toBe("personal.email");
  });

  it("distinguishes residence country from phone country code", () => {
    const fields = [
      scannedField({ ref: "1", label: "Country" }),
      scannedField({ ref: "2", label: "Phone Country Code" }),
    ];
    const suggestions = matchFields(sampleProfile(), fields);
    expect(suggestions.find((item) => item.ref === "1")?.path).toBe("personal.country");
    expect(suggestions.find((item) => item.ref === "2")?.path).toBe(
      "personal.phoneCountryCode",
    );
  });

  it("recognizes computed full name only when a full-name field is present", () => {
    const [fullName] = matchFields(sampleProfile(), [
      scannedField({ ref: "1", label: "Full Legal Name" }),
    ]);
    expect(fullName?.path).toBe("personal.fullName");
    expect(fullName?.value).toBe("Ada Lovelace");
    expect(
      matchFields(sampleProfile(), [scannedField({ ref: "1", label: "Name" })]),
    ).toEqual([]);
  });

  it("never auto-selects sensitive fields and omits them when the profile has no answer", () => {
    const profile = sampleProfile();
    const fields = [
      scannedField({
        ref: "1",
        label: "Are you legally authorized to work?",
        kind: "select",
        options: [
          { value: "yes", label: "Yes" },
          { value: "no", label: "No" },
        ],
      }),
      scannedField({ ref: "2", label: "Will you require sponsorship?" }),
    ];
    const suggestions = matchFields(profile, fields);
    expect(suggestions).toHaveLength(2);
    expect(suggestions.every((item) => item.sensitive && !item.selected)).toBe(true);
    expect(suggestions[0]?.value).toBe("Yes");

    const noAnswer = sampleProfile();
    noAnswer.workAuthorization.requiresSponsorship = "";
    expect(
      matchFields(noAnswer, [
        scannedField({ ref: "2", label: "Will you require sponsorship?" }),
      ]),
    ).toEqual([]);
  });

  it("never matches family, citizenship, birth, identifier, consent or self-identification fields", () => {
    const fields = [
      "Country of Citizenship",
      "Country of Birth",
      "Spouse First Name",
      "Father's First Name",
      "Previous Last Name",
      "Date of Birth",
      "Social Security Number",
      "Gender",
      "Veteran status",
      "I agree to the privacy policy and terms",
      "Applicant signature",
      "Emergency contact phone",
      "Reference email",
    ].map((label, index) => scannedField({ ref: String(index + 1), label }));
    expect(matchFields(sampleProfile(), fields)).toEqual([]);
  });

  it("does not auto-select a partial label match without an explicit attribute", () => {
    const [suggestion] = matchFields(sampleProfile(), [
      scannedField({ ref: "1", label: "Applicant First Name" }),
    ]);
    expect(suggestion?.path).toBe("personal.firstName");
    expect(suggestion?.selected).toBe(false);
  });

  it("does not auto-select fields that already contain a value", () => {
    const [suggestion] = matchFields(sampleProfile(), [
      scannedField({ ref: "1", label: "Email Address", hasValue: true }),
    ]);
    expect(suggestion?.selected).toBe(false);
    expect(suggestion?.hasValue).toBe(true);
    expect(suggestion?.reason).toContain("already has a value");
  });

  it("matches Workday repeating rows by row scope and does not cross rows", () => {
    const fields = [
      scannedField({
        ref: "1",
        label: "Job Title",
        automationId: "jobTitle",
        rowScope: "work[0]",
      }),
      scannedField({
        ref: "2",
        label: "Company",
        automationId: "company",
        rowScope: "work[0]",
      }),
      scannedField({
        ref: "3",
        label: "Job Title",
        automationId: "jobTitle",
        rowScope: "work[1]",
      }),
      scannedField({ ref: "4", label: "Job Title" }),
    ];
    const suggestions = matchFields(sampleProfile(), fields);
    expect(suggestions.find((item) => item.ref === "1")?.value).toBe("Lead Programmer");
    expect(suggestions.find((item) => item.ref === "2")?.value).toBe("Analytical Engines");
    expect(suggestions.find((item) => item.ref === "3")?.value).toBe("Research Assistant");
    expect(suggestions.find((item) => item.ref === "4")).toBeUndefined();
  });

  it("maps currently-employed only for the matching current role", () => {
    const fields = [
      scannedField({
        ref: "1",
        label: "I currently work here",
        kind: "checkbox",
        rowScope: "work[0]",
      }),
      scannedField({
        ref: "2",
        label: "I currently work here",
        kind: "checkbox",
        rowScope: "work[1]",
      }),
    ];
    const suggestions = matchFields(sampleProfile(), fields);
    expect(suggestions.find((item) => item.ref === "1")).toBeUndefined();
    expect(suggestions.find((item) => item.ref === "2")?.path).toBe("work[1].current");
  });

  it("uses Workday date context to distinguish start/end month and year", () => {
    const fields = [
      scannedField({
        ref: "1",
        label: "Start Date",
        ariaLabel: "Month",
        contextHints: ["formField-startDate", "workExperience-1"],
        rowScope: "work[0]",
      }),
      scannedField({
        ref: "2",
        label: "Start Date",
        ariaLabel: "Year",
        contextHints: ["formField-startDate", "workExperience-1"],
        rowScope: "work[0]",
      }),
      scannedField({
        ref: "3",
        label: "End Date",
        ariaLabel: "Month",
        contextHints: ["formField-endDate", "workExperience-1"],
        rowScope: "work[0]",
      }),
      scannedField({
        ref: "4",
        label: "End Date",
        ariaLabel: "Year",
        contextHints: ["formField-endDate", "workExperience-1"],
        rowScope: "work[0]",
      }),
    ];
    const suggestions = matchFields(sampleProfile(), fields);
    expect(suggestions.find((item) => item.ref === "1")?.path).toBe("work[0].startMonth");
    expect(suggestions.find((item) => item.ref === "2")?.path).toBe("work[0].startYear");
    expect(suggestions.find((item) => item.ref === "3")?.path).toBe("work[0].endMonth");
    expect(suggestions.find((item) => item.ref === "4")?.path).toBe("work[0].endYear");
  });

  it("matches education rows without confusing degree and major", () => {
    const fields = [
      scannedField({
        ref: "1",
        label: "School",
        rowScope: "education[0]",
      }),
      scannedField({
        ref: "2",
        label: "Degree",
        rowScope: "education[0]",
      }),
      scannedField({
        ref: "3",
        label: "Field of Study",
        rowScope: "education[0]",
      }),
      scannedField({
        ref: "4",
        label: "GPA",
        rowScope: "education[0]",
      }),
    ];
    const suggestions = matchFields(sampleProfile(), fields);
    expect(suggestions.map((item) => item.path)).toEqual([
      "education[0].institution",
      "education[0].degree",
      "education[0].fieldOfStudy",
      "education[0].gpa",
    ]);
  });

  it("returns no suggestions for an empty profile", () => {
    expect(
      matchFields(blankProfile(), [scannedField({ ref: "1", label: "Email Address" })]),
    ).toEqual([]);
  });

  it("keeps autocomplete and label signals coherent when scoring", () => {
    const entry = {
      path: "personal.email",
      label: "Email",
      value: "ada@example.com",
      aliases: ["email", "email address"],
      autocomplete: ["email"],
    };
    const byAutocomplete = scoreCandidate(
      scannedField({ ref: "1", label: "Contact", autocomplete: "email" }),
      entry,
    );
    const byLabel = scoreCandidate(
      scannedField({ ref: "2", label: "Email Address" }),
      entry,
    );
    expect(byAutocomplete.score).toBeGreaterThanOrEqual(byLabel.score);
    expect(byAutocomplete.score).toBeGreaterThanOrEqual(95);
  });

  it("matches enabled saved answers, respects the free limit and never overrides protected fields", () => {
    const profile = sampleProfile({
      answers: [
        {
          id: "hear-about-us",
          question: "How did you hear about us?",
          keywords: "referral source, source",
          answer: "A friend",
          enabled: true,
        },
        {
          id: "start-date",
          question: "When can you start?",
          keywords: "availability, start date",
          answer: "Four weeks",
          enabled: true,
        },
        {
          id: "disabled",
          question: "What is your favourite colour?",
          keywords: "",
          answer: "Blue",
          enabled: false,
        },
      ],
    });
    const fields = [
      scannedField({ ref: "1", label: "How did you hear about us?" }),
      scannedField({ ref: "2", label: "When can you start?" }),
      scannedField({ ref: "3", label: "What is your favourite colour?" }),
      scannedField({ ref: "4", label: "Gender" }),
    ];
    const limited = matchFields(profile, fields, { customAnswerLimit: 1 });
    expect(limited.find((item) => item.ref === "1")?.path).toBe("answers.hear-about-us");
    expect(limited.find((item) => item.ref === "1")?.selected).toBe(true);
    expect(limited.find((item) => item.ref === "2")).toBeUndefined();
    expect(limited.find((item) => item.ref === "3")).toBeUndefined();
    expect(limited.find((item) => item.ref === "4")).toBeUndefined();
  });

  it("requires explicit review when a saved answer lands on work authorization", () => {
    const profile = sampleProfile({
      workAuthorization: { authorized: "Yes", requiresSponsorship: "" },
      answers: [
        {
          id: "sponsor",
          question: "Will you require sponsorship?",
          keywords: "visa sponsorship",
          answer: "No",
          enabled: true,
        },
      ],
    });
    const [suggestion] = matchFields(profile, [
      scannedField({ ref: "1", label: "Will you require sponsorship?" }),
    ]);
    expect(suggestion?.path).toBe("answers.sponsor");
    expect(suggestion?.sensitive).toBe(true);
    expect(suggestion?.selected).toBe(false);
  });
});
