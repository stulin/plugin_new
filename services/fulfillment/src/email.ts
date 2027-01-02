function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(seconds: number): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(seconds * 1000));
}

export interface LicenseEmail {
  subject: string;
  text: string;
  html: string;
}

export function buildLicenseEmail(input: {
  licenseToken: string;
  transactionId: string;
  expiresAt: number;
  supportEmail: string;
  siteUrl: string;
}): LicenseEmail {
  const expires = formatDate(input.expiresAt);
  const subject = "Your ApplyLore Pro license key";
  const text = [
    "Hello,",
    "",
    "Thank you for purchasing ApplyLore Pro. Your signed license key is ready.",
    "",
    "License key:",
    input.licenseToken,
    "",
    `Order reference: ${input.transactionId}`,
    `Valid through: ${expires} (UTC)`,
    "",
    "How to activate it:",
    "1. Open the ApplyLore side panel and unlock your local vault.",
    "2. Open the Pro tab.",
    '3. Paste the license key above and select "Activate license".',
    "4. Return to Autofill and scan your application page again.",
    "",
    "Keep this email and key private. ApplyLore will never ask for your vault passphrase.",
    "The key is verified offline by the extension; no account is required.",
    "",
    `Questions or delivery problems? Reply to this email or contact ${input.supportEmail}.`,
    `ApplyLore: ${input.siteUrl}`,
    "",
    "This is a transactional email about your purchase.",
  ].join("\n");

  const safeToken = escapeHtml(input.licenseToken);
  const safeSupport = escapeHtml(input.supportEmail);
  const safeSite = escapeHtml(input.siteUrl);
  const html = [
    '<!doctype html>',
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${escapeHtml(subject)}</title>`,
    "</head>",
    '<body style="margin:0;padding:24px;background:#f4f1ea;color:#1c2621;font-family:Arial,sans-serif;line-height:1.55;">',
    '<div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #d8d2c5;border-radius:14px;padding:28px;">',
    '<p style="margin:0 0 8px;color:#4c6658;font-size:13px;letter-spacing:.08em;text-transform:uppercase;">ApplyLore Pro</p>',
    '<h1 style="margin:0 0 16px;font-size:26px;line-height:1.2;">Your license key is ready</h1>',
    '<p style="margin:0 0 18px;">Thank you for purchasing ApplyLore Pro. Keep this email so you can activate or restore your license later.</p>',
    '<p style="margin:0 0 6px;font-weight:bold;">License key</p>',
    `<pre style="margin:0 0 18px;padding:14px;background:#f6f3eb;border:1px solid #d8d2c5;border-radius:10px;white-space:pre-wrap;word-break:break-all;font-family:Consolas,monospace;font-size:13px;">${safeToken}</pre>`,
    `<p style="margin:0 0 4px;"><strong>Order reference:</strong> ${escapeHtml(input.transactionId)}</p>`,
    `<p style="margin:0 0 20px;"><strong>Valid through:</strong> ${escapeHtml(expires)} (UTC)</p>`,
    '<h2 style="margin:22px 0 8px;font-size:18px;">How to activate it</h2>',
    '<ol style="margin:0 0 20px;padding-left:22px;">',
    "<li>Open the ApplyLore side panel and unlock your local vault.</li>",
    "<li>Open the <strong>Pro</strong> tab.</li>",
    '<li>Paste the license key above and select <strong>Activate license</strong>.</li>',
    "<li>Return to Autofill and scan your application page again.</li>",
    "</ol>",
    '<p style="margin:0 0 20px;padding:12px 14px;background:#eef5f0;border-left:4px solid #3e6b52;border-radius:6px;">Keep this email and key private. ApplyLore will never ask for your vault passphrase. The key is verified offline by the extension; no account is required.</p>',
    `<p style="margin:0 0 6px;">Questions or delivery problems? Reply to this email or contact <a href="mailto:${safeSupport}">${safeSupport}</a>.</p>`,
    `<p style="margin:0 0 20px;"><a href="${safeSite}">${safeSite}</a></p>`,
    '<p style="margin:0;color:#6b716d;font-size:12px;">This is a transactional email about your purchase.</p>',
    "</div>",
    "</body>",
    "</html>",
  ].join("");

  return { subject, text, html };
}
