import { beforeEach, describe, expect, it, vi } from "vitest";
import { detectAts, workdayRowScope } from "../src/content/adapters";
import { resolveTarget, scanDocument } from "../src/content/scanner";

describe("page scanner", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("detects supported ATS domains without broad matching", () => {
    expect(detectAts("acme.wd5.myworkdayjobs.com").name).toBe("Workday");
    expect(detectAts("boards.greenhouse.io").name).toBe("Greenhouse");
    expect(detectAts("jobs.lever.co").name).toBe("Lever");
    expect(detectAts("jobs.ashbyhq.com").name).toBe("Ashby");
    expect(detectAts("example.com").id).toBe("generic");
    expect(detectAts("app.ashbyhq.com").id).toBe("generic");
  });

  it("scans visible controls, labels, selects, checkboxes and radio groups", () => {
    document.body.innerHTML = `
      <label for="fn">First name</label><input id="fn" name="first_name" autocomplete="given-name" />
      <label for="email">Email address</label><input id="email" type="email" />
      <label for="country">Country</label><select id="country">
        <option value="">Select</option><option value="US">United States</option>
      </select>
      <fieldset>
        <legend>Gender</legend>
        <label><input type="radio" name="gender" value="male" /> Male</label>
        <label><input type="radio" name="gender" value="female" checked /> Female</label>
      </fieldset>
      <label><input id="current" type="checkbox" /> I currently work here</label>
      <input type="password" id="pw" />
      <input type="hidden" name="secret" value="hidden" />
      <input id="disabled" disabled />
      <div hidden><input id="hidden" /></div>
    `;
    const { fields } = scanDocument(document, { skipVisibility: true });
    expect(fields.some((field) => field.id === "pw")).toBe(false);
    expect(fields.some((field) => field.name === "secret")).toBe(false);
    expect(fields.some((field) => field.id === "disabled")).toBe(false);
    expect(fields.some((field) => field.id === "hidden")).toBe(false);

    const first = fields.find((field) => field.id === "fn");
    expect(first?.label).toBe("First name");
    expect(first?.autocomplete).toBe("given-name");
    expect(first?.kind).toBe("text");

    const select = fields.find((field) => field.id === "country");
    expect(select?.kind).toBe("select");
    expect(select?.options.map((option) => option.label)).toEqual([
      "Select",
      "United States",
    ]);

    const gender = fields.find((field) => field.kind === "radio");
    expect(gender?.label).toBe("Gender");
    expect(gender?.hasValue).toBe(true);
    expect(gender?.options.map((option) => option.label)).toEqual(["Male", "Female"]);

    const checkbox = fields.find((field) => field.id === "current");
    expect(checkbox?.kind).toBe("checkbox");
    expect(checkbox?.label).toBe("I currently work here");
    expect(checkbox?.hasValue).toBe(false);
  });

  it("retains references until the next scan", () => {
    document.body.innerHTML = `
      <label for="name">Name</label><input id="name" />
      <label for="email">Email</label><input id="email" />
    `;
    const first = scanDocument(document, { skipVisibility: true });
    const ref = first.fields[0]?.ref;
    expect(ref).toBeTruthy();
    expect(resolveTarget(ref ?? "")).toBeInstanceOf(HTMLInputElement);
    const second = scanDocument(document, { skipVisibility: true });
    expect(second.fields[0]?.ref).not.toBe(ref);
    expect(resolveTarget(ref ?? "")).toBeUndefined();
  });

  it("scans controls inside open shadow roots", () => {
    document.body.innerHTML = `<div id="host"></div>`;
    const host = document.getElementById("host");
    const shadow = host?.attachShadow({ mode: "open" });
    shadow!.innerHTML = `<label for="city">City</label><input id="city" />`;
    const { fields } = scanDocument(document, { skipVisibility: true });
    expect(fields.map((field) => field.id)).toEqual(["city"]);
  });

  it("separates same-named radio groups in different forms", () => {
    document.body.innerHTML = `
      <form><fieldset><legend>Choice A</legend>
        <label><input type="radio" name="shared" value="a" /> A</label>
      </fieldset></form>
      <form><fieldset><legend>Choice B</legend>
        <label><input type="radio" name="shared" value="b" /> B</label>
      </fieldset></form>`;
    const { fields } = scanDocument(document, { skipVisibility: true });
    expect(fields.filter((field) => field.kind === "radio")).toHaveLength(2);
  });

  it("skips controls hidden by an ancestor opacity or display style", () => {
    const rect = {
      width: 120,
      height: 24,
      top: 0,
      left: 0,
      right: 120,
      bottom: 24,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    } as DOMRect;
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockReturnValue(rect);
    try {
      document.body.innerHTML = `
        <div style="opacity: 0"><input id="ghost" /></div>
        <div style="display: none"><input id="gone" /></div>
        <label for="visible">Visible</label><input id="visible" />`;
      const { fields } = scanDocument(document);
      expect(fields.map((field) => field.id)).toEqual(["visible"]);
    } finally {
      rectSpy.mockRestore();
    }
  });

  it("recognizes Workday repeating row scopes and nearest automation contexts", () => {
    document.body.innerHTML = `
      <div data-automation-id="workExperience-1">
        <div data-automation-id="formField-startDate">
          <label>Start Date</label>
          <input aria-label="Year" id="start-year" />
        </div>
        <input data-automation-id="jobTitle" id="job-title" />
      </div>
      <div data-automation-id="education-2">
        <input data-automation-id="school" id="school" />
      </div>
    `;
    const start = document.getElementById("start-year")!;
    const title = document.getElementById("job-title")!;
    const school = document.getElementById("school")!;
    expect(workdayRowScope(start)).toBe("work[0]");
    expect(workdayRowScope(title)).toBe("work[0]");
    expect(workdayRowScope(school)).toBe("education[1]");

    const { fields } = scanDocument(document, { skipVisibility: true });
    const startField = fields.find((field) => field.id === "start-year");
    expect(startField?.rowScope).toBe("work[0]");
    expect(startField?.contextHints).toContain("formField-startDate");
    expect(startField?.contextHints).toContain("workExperience-1");
    expect(startField?.ariaLabel).toBe("Year");
  });

  it("discovers accessible combobox triggers and input typeaheads", () => {
    document.body.innerHTML = `
      <span id="source-label">How did you hear about us?</span>
      <button id="source-trigger" type="button" role="combobox"
        aria-haspopup="listbox" aria-labelledby="source-label"
        aria-controls="source-list" aria-expanded="false">Select one</button>
      <ul id="source-list" role="listbox" hidden>
        <li role="option">A friend</li>
      </ul>
      <input id="city-input" role="combobox" aria-label="City"
        aria-autocomplete="list" />
      <button id="disabled-trigger" role="combobox" aria-disabled="true">Select one</button>`;
    const { fields } = scanDocument(document, { skipVisibility: true });
    const trigger = fields.find((field) => field.id === "source-trigger");
    expect(trigger?.kind).toBe("combobox");
    expect(trigger?.label).toBe("How did you hear about us?");
    expect(trigger?.hasValue).toBe(false);
    const city = fields.find((field) => field.id === "city-input");
    expect(city?.kind).toBe("combobox");
    expect(fields.some((field) => field.id === "disabled-trigger")).toBe(false);
  });
});
