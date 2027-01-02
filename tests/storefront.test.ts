import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function read(relative: string): string {
  return fs.readFileSync(path.join(root, relative), "utf8");
}

describe("live storefront and Paddle checkout", () => {
  const config = JSON.parse(read("config/commerce.live.json")) as {
    checkoutUrl: string;
    supportEmail: string;
  };
  const checkoutJs = read("docs/checkout.js");
  const checkoutHtml = read("docs/checkout.html");
  const pricing = read("docs/pricing.html");
  const homepage = read("docs/index.html");
  const privacy = read("docs/privacy.html");
  const terms = read("docs/terms.html");
  const refund = read("docs/refund.html");

  it("uses the live Paddle page and a non-sample support mailbox", () => {
    expect(config.checkoutUrl).toBe("https://stulin.github.io/plugin_new/checkout.html");
    expect(config.supportEmail).toBe("5linruihao@gmail.com");
    expect(config.checkoutUrl).not.toMatch(/example\.(?:com|test)$/i);
    expect(config.supportEmail).not.toMatch(/@example\.(?:com|test)$/i);
  });

  it("loads Paddle.js and opens the configured live price", () => {
    expect(checkoutHtml).toContain("https://cdn.paddle.com/paddle/v2/paddle.js");
    expect(checkoutHtml).toContain('src="checkout.js"');
    expect(checkoutHtml).toContain("$29");
    expect(checkoutHtml).toContain("Paddle.com Market Ltd");
    expect(checkoutHtml).toContain("12-month license");
    expect(checkoutJs).toMatch(/const PADDLE_CLIENT_TOKEN = "live_[A-Za-z0-9]+";/);
    expect(checkoutJs).toMatch(/const PADDLE_PRICE_ID = "pri_[A-Za-z0-9]+";/);
    expect(checkoutJs).toContain("window.Paddle.Initialize");
    expect(checkoutJs).toContain("window.Paddle.Checkout.open");
    expect(checkoutJs).toContain(
      'const SUCCESS_URL = "https://stulin.github.io/plugin_new/thanks.html";',
    );
    expect(checkoutJs).toContain('const SUPPORT_EMAIL = "5linruihao@gmail.com";');
  });

  it("publishes the price, refund route and private contact across the site", () => {
    expect(pricing).toContain("<title>Pricing · ApplyLore</title>");
    expect(pricing).toContain("$29");
    expect(pricing).toContain("12-month");
    expect(pricing).toContain('href="checkout.html"');
    expect(pricing).toContain('href="refund.html"');
    expect(pricing).toContain("Paddle.com Market Ltd");
    expect(homepage).toContain('href="checkout.html"');
    expect(homepage).toContain('href="refund.html"');
    expect(homepage).toContain('href="pricing.html"');
    expect(homepage).toContain("$29");
    expect(homepage).toContain("mailto:5linruihao@gmail.com");
    expect(homepage).toContain("no backend for your profile");
    expect(checkoutHtml).toContain("No developer server for profile data; no in-extension analytics");
    expect(checkoutHtml).not.toContain("No developer server or analytics");
    expect(refund).toContain("30-day");
    expect(refund).toContain("mailto:5linruihao@gmail.com");
    for (const page of [privacy, terms, refund, checkoutHtml]) {
      expect(page).toContain("5linruihao@gmail.com");
    }
    expect(privacy).toContain("Paddle.com Market Ltd");
    expect(terms).toContain("Paddle.com Market Ltd");
  });
});
