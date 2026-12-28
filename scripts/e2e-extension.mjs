import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const extensionDir = path.join(root, "dist");
const artifactsDir = path.join(root, "tests", "artifacts");
fs.mkdirSync(artifactsDir, { recursive: true });
const build = spawnSync(process.execPath, [path.join(root, "scripts", "build.mjs")], {
  env: { ...process.env, AUTOFILL_TEST_HOOKS: "1", APPLYLORE_SAMPLE_COMMERCE: "1" },
  stdio: "inherit",
});
if (build.status !== 0) process.exit(build.status ?? 1);

const fixture = fs.readFileSync(
  path.join(root, "tests", "fixtures", "workday.html"),
  "utf8",
);
const jobUrl = "https://acme.wd5.myworkdayjobs.com/en-US/External/apply";
const profile = {
  schemaVersion: 2,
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
  workAuthorization: { authorized: "Yes", requiresSponsorship: "No" },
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
  ],
  answers: [
    {
      id: "hear-about-us",
      question: "How did you hear about us?",
      keywords: "referral source, where did you hear",
      answer: "A friend",
      enabled: true,
    },
    {
      id: "start-window",
      question: "When can you start?",
      keywords: "start date, availability",
      answer: "Four weeks",
      enabled: true,
    },
    {
      id: "relocation",
      question: "Are you willing to relocate?",
      keywords: "relocation, open to moving",
      answer: "Yes",
      enabled: true,
    },
    {
      id: "office-preference",
      question: "Which office location do you prefer?",
      keywords: "office preference, preferred office",
      answer: "London",
      enabled: true,
    },
  ],
  skills: "Mathematics, Analysis, Writing",
  languages: "English, French",
  updatedAt: new Date().toISOString(),
};

let context;
let failed = false;
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed = true;
}

try {
  context = await chromium.launchPersistentContext("", {
    headless: process.env.HEADLESS === "1",
    viewport: { width: 1280, height: 900 },
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
    ],
  });
  let [worker] = context.serviceWorkers();
  if (!worker) worker = await context.waitForEvent("serviceworker", { timeout: 15000 });
  const extensionId = new URL(worker.url()).host;
  check("MV3 extension service worker loaded", Boolean(extensionId), extensionId);

  await context.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith("https://acme.wd5.myworkdayjobs.com/")) {
      return route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: fixture,
      });
    }
    if (url.startsWith("https://checkout.example.com/")) {
      return route.fulfill({
        status: 200,
        contentType: "text/html; charset=utf-8",
        body: "<!doctype html><title>Sample checkout</title><p>Sample checkout</p>",
      });
    }
    if (url.startsWith("chrome-extension://") || url.startsWith("http://127.0.0.1")) {
      return route.continue();
    }
    return route.abort();
  });

  const jobPage = await context.newPage();
  await jobPage.goto(jobUrl, { waitUntil: "domcontentloaded" });
  await jobPage.waitForSelector("#firstName", { timeout: 15000 });

  const jobTabId = await worker.evaluate(async () => {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs[0]?.id ?? null;
  });
  check("Workday fixture tab resolved", jobTabId != null, String(jobTabId));

  const panel = await context.newPage();
  await panel.setViewportSize({ width: 380, height: 900 });
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html?tab=${jobTabId}`);
  await panel.waitForSelector("#onboardingView:not([hidden])", { timeout: 5000 });
  await panel.screenshot({ path: path.join(artifactsDir, "raw-onboarding.png") });
  await panel.fill("#passphraseInput", "correct horse battery staple");
  await panel.fill("#passphraseConfirm", "correct horse battery staple");
  await panel.check("#consentCheckbox");
  await panel.click("#vaultSubmitButton");
  await panel.waitForSelector("#appRoot:not([hidden])", { timeout: 10000 });
  check(
    "first-run disclosure creates an encrypted vault",
    (await panel.locator("#profileView").isVisible()) === true,
  );
  const storageAfterSetup = await worker.evaluate(() => chrome.storage.local.get(null));
  check(
    "profile data is encrypted at rest with no legacy plaintext copy",
    JSON.stringify(storageAfterSetup).includes('"ciphertext"') &&
      JSON.stringify(storageAfterSetup).includes("ada@example.com") === false &&
      storageAfterSetup["jobAutofill.profile.v1"] === undefined &&
      storageAfterSetup["jobAutofill.profile.v2"] === undefined,
    JSON.stringify(Object.keys(storageAfterSetup)),
  );

  panel.once("dialog", (dialog) => void dialog.accept());
  await panel.setInputFiles("#importFile", {
    name: "profile.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(profile), "utf8"),
  });
  await panel.waitForFunction(
    () => /imported/i.test(document.getElementById("profileStatus")?.textContent ?? ""),
    undefined,
    { timeout: 10000 },
  );
  const answerSection = panel
    .locator("details.form-section")
    .filter({ hasText: "Saved answers" })
    .first();
  await answerSection.evaluate((element) => element.scrollIntoView({ block: "start" }));
  await panel.waitForTimeout(120);
  await panel.screenshot({ path: path.join(artifactsDir, "raw-answers.png") });
  await panel.click("#autofillTab");
  await panel.click("#scanButton");
  try {
    await panel.waitForSelector(".suggestion", { timeout: 5000 });
  } catch {
    await panel.click("#scanButton");
    await panel.waitForSelector(".suggestion", { timeout: 10000 });
  }
  check(
    "side panel detects the Workday page",
    (await panel.locator("#atsName").innerText()) === "Workday",
  );
  await panel.waitForFunction(() => {
    const button = document.getElementById("fillButton");
    return button instanceof HTMLButtonElement && !button.disabled;
  });
  const firstValue = await panel
    .locator(".suggestion")
    .first()
    .locator(".suggestion-value")
    .inputValue();
  check("side panel builds editable suggestions from the local profile", firstValue.length > 0);
  const fieldTitles = await panel.locator(".suggestion .field-label").allInnerTexts();
  check(
    "repeated Workday date fields get contextual titles",
    fieldTitles.includes("Work start month #1") &&
      fieldTitles.includes("Work start year #1"),
    JSON.stringify(fieldTitles.slice(0, 14)),
  );
  const booleanValues = await panel.locator(".suggestion .boolean-value").allInnerTexts();
  check(
    "checkbox suggestions use plain-language intent",
    booleanValues.some((text) => text.includes("Check this box")) &&
      !booleanValues.some((text) => text.trim().toLowerCase() === "true"),
    JSON.stringify(booleanValues),
  );
  check(
    "side-panel layout fits its narrow viewport",
    await panel.evaluate(
      () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
    ),
  );
  await panel.screenshot({ path: path.join(artifactsDir, "raw-review.png") });
  const sensitiveSuggestionCount = await panel
    .locator(".suggestion.is-sensitive")
    .count();
  const checkedSensitiveCount = await panel
    .locator('.suggestion.is-sensitive input[type="checkbox"]:checked')
    .count();
  check(
    "sensitive suggestions are shown but start unchecked",
    sensitiveSuggestionCount >= 1 && checkedSensitiveCount === 0,
    JSON.stringify({ sensitiveSuggestionCount, checkedSensitiveCount }),
  );
  await panel.click("#fillButton");
  await panel.waitForFunction(() => {
    const status = document.getElementById("globalStatus");
    return status && !status.hidden && /^Filled /.test(status.textContent ?? "");
  });

  const values = await jobPage.evaluate(() => {
    const value = (id) => (document.getElementById(id)?.value ?? "");
    const text = (id) => (document.getElementById(id)?.textContent ?? "").trim();
    const checked = (id) => Boolean(document.getElementById(id)?.checked);
    return {
      country: value("country"),
      firstName: value("firstName"),
      lastName: value("lastName"),
      email: value("email"),
      phone: value("phone"),
      linkedin: value("linkedin"),
      hearAboutUs: text("hear-about-us"),
      hearAboutUsExpanded: document.getElementById("hear-about-us")?.getAttribute("aria-expanded"),
      officePreference: value("office-preference"),
      work1Title: value("work1-title"),
      work1Company: value("work1-company"),
      work1Location: value("work1-location"),
      work1StartMonth: value("work1-start-month"),
      work1StartYear: value("work1-start-year"),
      work1EndMonth: value("work1-end-month"),
      work1EndYear: value("work1-end-year"),
      work1Current: checked("work1-current"),
      work1Description: value("work1-description"),
      work2Title: value("work2-title"),
      work2Company: value("work2-company"),
      work2StartMonth: value("work2-start-month"),
      work2StartYear: value("work2-start-year"),
      work2Current: checked("work2-current"),
      educationSchool: value("edu1-school"),
      educationDegree: value("edu1-degree"),
      educationField: value("edu1-field"),
      educationStartYear: value("edu1-start-year"),
      educationEndYear: value("edu1-end-year"),
      educationGpa: value("edu1-gpa"),
      gender: value("gender"),
      workAuth: value("work-auth"),
      favoriteColor: value("favorite-color"),
      submitted: window.__submitted,
    };
  });
  check(
    "contact fields filled in Chrome",
    values.country === "GB" &&
      values.firstName === "Ada" &&
      values.lastName === "Lovelace" &&
      values.email === "ada@example.com" &&
      values.phone === "5550100" &&
      values.linkedin === "https://linkedin.com/in/ada",
    JSON.stringify({ country: values.country, firstName: values.firstName, email: values.email }),
  );
  check(
    "a saved answer fills an accessible ARIA combobox",
    values.hearAboutUs === "A friend" && values.hearAboutUsExpanded === "false",
    JSON.stringify({
      hearAboutUs: values.hearAboutUs,
      expanded: values.hearAboutUsExpanded,
    }),
  );
  check(
    "the free plan ignores saved answers beyond the first three",
    values.officePreference === "",
    JSON.stringify({ officePreference: values.officePreference }),
  );
  check(
    "first Workday experience row filled with its own dates and description",
    values.work1Title === "Lead Programmer" &&
      values.work1Company === "Analytical Engines" &&
      values.work1Location === "London" &&
      values.work1StartMonth === "06" &&
      values.work1StartYear === "1842" &&
      values.work1EndMonth === "03" &&
      values.work1EndYear === "1843" &&
      values.work1Current === false &&
      values.work1Description === "Wrote notes on the analytical engine.",
    JSON.stringify(values).slice(0, 500),
  );
  check(
    "second Workday experience row filled without leaking row-one values",
    values.work2Title === "Research Assistant" &&
      values.work2Company === "Royal Observatory" &&
      values.work2StartMonth === "01" &&
      values.work2StartYear === "1840" &&
      values.work2Current === true,
  );
  check(
    "Workday education row filled, including degree dropdown",
    values.educationSchool === "University of London" &&
      values.educationDegree === "masters" &&
      values.educationField === "Mathematics" &&
      values.educationStartYear === "1837" &&
      values.educationEndYear === "1840" &&
      values.educationGpa === "4.0",
  );
  check(
    "self-identification stayed empty and sensitive work authorization was not auto-filled",
    values.gender === "" && values.workAuth === "",
    JSON.stringify({ gender: values.gender, workAuth: values.workAuth }),
  );
  check("unmapped field untouched", values.favoriteColor === "");
  check("extension never submitted the application", values.submitted === false);
  await panel.screenshot({
    path: path.join(artifactsDir, "panel-workday.png"),
    fullPage: true,
  });
  await jobPage.screenshot({
    path: path.join(artifactsDir, "workday-fixture.png"),
    fullPage: true,
  });
  await panel.click("#proTab");
  check(
    "sample checkout CTA is visible in the sample commerce build",
    await panel.locator("#buyProButton").isVisible(),
  );
  const supportEmail = await panel.locator("#supportEmailLink").innerText();
  check(
    "private support email sample is wired into the Pro screen",
    supportEmail === "support@example.com" &&
      (await panel.locator("#supportEmailLink").getAttribute("href")) ===
        "mailto:support@example.com",
    supportEmail,
  );
  const popupPromise = context.waitForEvent("page");
  await panel.click("#buyProButton");
  const popup = await popupPromise;
  await popup.waitForLoadState("domcontentloaded");
  check(
    "sample checkout opens externally",
    popup.url().startsWith("https://checkout.example.com/"),
    popup.url(),
  );
  await popup.close();
} catch (error) {
  check("E2E harness ran to completion", false, String(error));
} finally {
  await context?.close().catch(() => {});
}

if (failed) process.exit(1);
