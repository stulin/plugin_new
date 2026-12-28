import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fillTarget,
  optionScore,
  parseBooleanValue,
} from "../src/content/filler";

describe("page filler", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
  });

  it("fills text inputs through the native setter and fires events", async () => {
    document.body.innerHTML = `<input id="email" />`;
    const input = document.getElementById("email") as HTMLInputElement;
    const inputListener = vi.fn();
    const changeListener = vi.fn();
    input.addEventListener("input", inputListener);
    input.addEventListener("change", changeListener);
    const result = await fillTarget(input, "ada@example.com");
    expect(result.status).toBe("filled");
    expect(input.value).toBe("ada@example.com");
    expect(inputListener).toHaveBeenCalled();
    expect(changeListener).toHaveBeenCalled();
    expect((await fillTarget(input, "ada@example.com")).status).toBe("already-set");
  });

  it("refuses custom combobox controls instead of faking a fill", async () => {
    document.body.innerHTML = `<input id="combo" role="combobox" />`;
    const input = document.getElementById("combo") as HTMLInputElement;
    const result = await fillTarget(input, "Business");
    expect(result.status).toBe("unsupported");
    expect(input.value).toBe("");
  });

  it("selects the best matching native option", async () => {
    document.body.innerHTML = `
      <select id="country">
        <option value="">Select one</option>
        <option value="CA">Canada</option>
        <option value="US">United States of America</option>
      </select>`;
    const select = document.getElementById("country") as HTMLSelectElement;
    const result = await fillTarget(select, "United States");
    expect(result.status).toBe("filled");
    expect(select.value).toBe("US");

    const unknown = await fillTarget(select, "Atlantis");
    expect(unknown.status).toBe("no-option-match");
  });

  it("checks checkboxes and respects an already-checked value", async () => {
    document.body.innerHTML = `<input id="current" type="checkbox" />`;
    const checkbox = document.getElementById("current") as HTMLInputElement;
    expect((await fillTarget(checkbox, "Yes")).status).toBe("filled");
    expect(checkbox.checked).toBe(true);
    expect((await fillTarget(checkbox, "true")).status).toBe("already-set");
    expect((await fillTarget(checkbox, "No")).status).toBe("filled");
    expect(checkbox.checked).toBe(false);
  });

  it("fills the matching radio in a group by its visible label", async () => {
    document.body.innerHTML = `
      <fieldset>
        <legend>Gender</legend>
        <label><input type="radio" name="gender" value="m" /> Male</label>
        <label><input type="radio" name="gender" value="d" /> Decline to self identify</label>
      </fieldset>`;
    const radios = Array.from(document.querySelectorAll('input[type="radio"]'));
    const result = await fillTarget(radios, "Decline to self identify");
    expect(result.status).toBe("filled");
    expect((radios[1] as HTMLInputElement).checked).toBe(true);
    expect((radios[0] as HTMLInputElement).checked).toBe(false);
    expect((await fillTarget(radios, "Decline to self identify")).status).toBe(
      "already-set",
    );
  });

  it("fills contenteditable regions", async () => {
    document.body.innerHTML = `<div id="note" contenteditable="true"></div>`;
    const note = document.getElementById("note") as HTMLElement;
    const result = await fillTarget(note, "Short answer");
    expect(result.status).toBe("filled");
    expect(note.textContent).toBe("Short answer");
  });

  it("reports stale elements and file inputs as not silently filled", async () => {
    const detached = document.createElement("input");
    expect((await fillTarget(detached, "x")).status).toBe("stale");
    const file = document.createElement("input");
    file.type = "file";
    document.body.append(file);
    expect((await fillTarget(file, "resume.pdf")).status).toBe("unsupported");
  });

  it("scores exact options above fuzzy alternatives and parses yes/no", () => {
    expect(optionScore("United States", "United States of America")).toBeGreaterThan(0.7);
    expect(optionScore("Male", "Female")).toBe(0);
    expect(optionScore("Male", "Male")).toBe(1);
    expect(parseBooleanValue("Yes")).toBe(true);
    expect(parseBooleanValue("No")).toBe(false);
  });
});
