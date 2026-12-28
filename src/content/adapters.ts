export interface AtsInfo {
  id: string;
  name: string;
}

const ATS_RULES: Array<{ test: (host: string) => boolean; info: AtsInfo }> = [
  {
    test: (host) => host.endsWith(".myworkdayjobs.com") || host.endsWith(".myworkdaysite.com"),
    info: { id: "workday", name: "Workday" },
  },
  {
    test: (host) => host === "boards.greenhouse.io" || host === "job-boards.greenhouse.io",
    info: { id: "greenhouse", name: "Greenhouse" },
  },
  {
    test: (host) => host === "jobs.lever.co",
    info: { id: "lever", name: "Lever" },
  },
  {
    test: (host) => host === "jobs.ashbyhq.com",
    info: { id: "ashby", name: "Ashby" },
  },
];

export function detectAts(hostname = ""): AtsInfo {
  const host = hostname.toLowerCase();
  for (const rule of ATS_RULES) {
    if (rule.test(host)) return rule.info;
  }
  return { id: "generic", name: "This page" };
}

export function workdayRowScope(element: Element): string | undefined {
  let node: Element | null = element;
  while (node && node.tagName !== "HTML") {
    if (node.hasAttribute("data-automation-id")) {
      const value = node.getAttribute("data-automation-id") ?? "";
      const work = /^workExperience-(\d+)(?:$|[-_])/i.exec(value);
      if (work?.[1]) return `work[${Math.max(0, Number(work[1]) - 1)}]`;
      const education = /^education-(\d+)(?:$|[-_])/i.exec(value);
      if (education?.[1]) return `education[${Math.max(0, Number(education[1]) - 1)}]`;
    }
    node = node.parentElement;
  }
  return undefined;
}
